/** The three ways Football Manager prints a view: web page, text file and CSV. */
export type ExportFormat = 'html' | 'text' | 'csv';

export interface RawTable {
  format: ExportFormat;
  headers: string[];
  rows: string[][];
}

/** Works out the format from the content, since FM's file extensions can't be trusted (text exports are saved as .rtf). */
export function detectFormat(input: string): ExportFormat {
  if (/<table[\s>]/i.test(input)) return 'html';
  const firstLine = input.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  return firstLine.trimStart().startsWith('|') ? 'text' : 'csv';
}

export function readTable(input: string): RawTable {
  const text = input.replace(/^\uFEFF/, '');
  const format = detectFormat(text);
  const grid =
    format === 'html' ? readHtml(text) : format === 'text' ? readText(text) : readCsv(text);
  const [headers = [], ...rows] = grid.filter((row) => row.some((cell) => cell !== ''));
  return { format, headers, rows };
}

function readHtml(input: string): string[][] {
  const doc = new DOMParser().parseFromString(input, 'text/html');
  const table = doc.querySelector('table');
  if (!table) return [];
  return Array.from(table.querySelectorAll('tr')).map((tr) =>
    Array.from(tr.querySelectorAll('th, td')).map((cell) => clean(cell.textContent ?? '')),
  );
}

function readText(input: string): string[][] {
  return input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|') && !/^\|[\s-]*\|?$/.test(line))
    .map((line) => line.replace(/^\|/, '').replace(/\|$/, '').split('|').map(clean));
}

/**
 * A quote only opens a quoted value at the start of a cell; anywhere else, as in
 * a height of 6'1", it is part of the value. One that opens a cell but turns out
 * not to close it is part of the value too, so it can't take the rows below along.
 */
function readCsv(input: string): string[][] {
  const delimiter = guessDelimiter(input.trimStart().split(/\r?\n/, 1)[0]);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let rowStart = 0;
  /** Where the quoted value being read, or last read, opened. */
  let opened = -1;
  /** Where a value that ran over a line break opened, in this row. */
  let overLines = -1;
  /** Quotes that opened a cell but never closed it. */
  const plain = new Set<number>();

  /** Reads the row again with that quote as part of its value. */
  const reread = (quote: number): number => {
    plain.add(quote);
    row = [];
    cell = '';
    quoted = false;
    overLines = -1;
    return rowStart - 1;
  };

  for (let i = 0; i <= input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === undefined) {
        i = reread(opened);
      } else if (ch === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
        // A value over several lines has to end where its cell ends.
        if (overLines === opened && !endsCell(input, i + 1, delimiter)) i = reread(opened);
      } else if (isBreak(ch) && plain.size) {
        // One quote was already left open, so don't trust the others across lines.
        i = reread(opened);
      } else {
        if (isBreak(ch)) overLines = opened;
        cell += ch;
      }
    } else if (ch === '"' && cell.trim() === '' && !plain.has(i)) {
      quoted = true;
      opened = i;
    } else if (ch === delimiter) {
      row.push(clean(cell));
      cell = '';
    } else if (ch === undefined || isBreak(ch)) {
      if (ch === undefined && cell === '' && !row.length) break;
      row.push(clean(cell));
      // Too few cells after a value over several lines: it took other rows with it.
      if (overLines >= 0 && rows.length && row.length < rows[0].length) {
        i = reread(overLines);
        continue;
      }
      if (ch === '\r' && input[i + 1] === '\n') i++;
      rows.push(row);
      row = [];
      cell = '';
      overLines = -1;
      rowStart = i + 1;
    } else {
      cell += ch;
    }
  }
  return rows;
}

const isBreak = (ch: string) => ch === '\n' || ch === '\r';

/** Whether nothing but spaces is left of the cell. */
function endsCell(input: string, from: number, delimiter: string): boolean {
  let i = from;
  while (input[i] === ' ') i++;
  return i >= input.length || input[i] === delimiter || isBreak(input[i]);
}

/** Comma, semicolon or tab, depending on the computer's regional settings. Counts only outside quotes. */
function guessDelimiter(headerLine: string): string {
  const counts = new Map<string, number>([
    [',', 0],
    [';', 0],
    ['\t', 0],
  ]);
  const quotedCell = /(^|[,;\t])\s*"(?:[^"]|"")*"/g;
  for (const ch of headerLine.replace(quotedCell, '$1')) {
    if (counts.has(ch)) counts.set(ch, counts.get(ch)! + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

/** One space between words, and accents in one Unicode form, so names from different exports match. */
function clean(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').trim();
}
