/** Says whether a value belongs in a column: null when a blank says nothing either way. */
export type ColumnCheck = (value: string) => boolean | null;

export interface AlignedHeaders {
  headers: string[];
  /** True when the export's headers weren't above their own values. */
  moved: boolean;
}

/** Share of the checked values that must fit before an arrangement is trusted. */
const GOOD_FIT = 0.9;
/** Enough rows to judge by, however long the export is. */
const SAMPLE_ROWS = 100;

/**
 * Some FM exports print the header row in the opposite order to the players,
 * with an unnamed column at one end. This compares the values with what each
 * known column holds and, when the headers don't fit as printed, looks for the
 * order that does: reversed, shifted sideways, or both. Headers that fit as
 * printed, or in no order at all, are returned untouched.
 */
export function alignHeaders(
  headers: string[],
  rows: string[][],
  checkFor: (header: string) => ColumnCheck | undefined,
): AlignedHeaders {
  const sample = rows.slice(0, SAMPLE_ROWS);
  const asPrinted = measure(headers, sample, checkFor);
  if (asPrinted.fit >= GOOD_FIT) return { headers, moved: false };

  const width = Math.max(headers.length, usualWidth(sample));
  const padded = [...headers, ...Array<string>(width - headers.length).fill('')];
  let best = { headers, score: asPrinted.score, moved: false };
  // Plain reversal comes first, so it wins a tie.
  for (const order of [[...padded].reverse(), padded]) {
    for (let shift = 0; shift < width; shift++) {
      const candidate = [...order.slice(shift), ...order.slice(0, shift)];
      const { fit, score } = measure(candidate, sample, checkFor);
      if (fit >= GOOD_FIT && score > best.score) best = { headers: candidate, score, moved: true };
    }
  }
  return { headers: best.headers, moved: best.moved };
}

function measure(
  headers: string[],
  rows: string[][],
  checkFor: (header: string) => ColumnCheck | undefined,
): { fit: number; score: number } {
  let right = 0;
  let wrong = 0;
  headers.forEach((header, i) => {
    const check = checkFor(header);
    if (!check) return;
    for (const row of rows) {
      const ok = check(row[i] ?? '');
      if (ok === true) right++;
      else if (ok === false) wrong++;
    }
  });
  return { fit: right + wrong ? right / (right + wrong) : 0, score: right - wrong };
}

/** The most common row length, so one odd row doesn't count. */
function usualWidth(rows: string[][]): number {
  const counts = new Map<number, number>();
  for (const row of rows) counts.set(row.length, (counts.get(row.length) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}
