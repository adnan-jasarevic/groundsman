import { Familiarity, Homegrown, PositionCode, TransferStatus } from '../domain/models';
import { alignHeaders, ColumnCheck } from './align-headers';
import {
  dateParts,
  DateOrder,
  guessDateOrder,
  isBlank,
  isUnknown,
  parseAge,
  parseDate,
  parsePositions,
  parseStars,
  StarRange,
} from './fm-values';
import { ExportFormat, ImportError, RawTable, readTable } from './read-table';

export { ImportError };

/** A player as read from an FM export, before it becomes part of a save. */
export interface ImportedPlayer {
  name: string;
  age: number;
  positions: Partial<Record<PositionCode, Familiarity>>;
  nationality?: string;
  ability?: StarRange;
  potential?: StarRange;
  /** ISO date the contract expires. */
  contractExpires?: string;
  /** FM's Playing Time, e.g. "Star Player", "Breakthrough Prospect". */
  squadStatus?: string;
  /** FM's Inf column as printed, e.g. "Wnt", "HGN". */
  info?: string;
  /**
   * Homegrown status: from FM's Home-Grown Status column, or the Inf column's
   * HGC and HGN flags. Null when the export says the player isn't homegrown;
   * absent when it doesn't say.
   */
  homegrown?: Homegrown | null;
  /**
   * From FM's Transfer Status column, or the Inf column's Lst flag. Null when
   * the export says there is none; absent when it doesn't say.
   */
  transferStatus?: TransferStatus | null;
  /** Columns with a value in this row that couldn't be read. */
  unread?: ColumnKey[];
}

export type ColumnKey =
  | 'name'
  | 'position'
  | 'bestPosition'
  | 'age'
  | 'nationality'
  | 'ability'
  | 'potential'
  | 'contractExpires'
  | 'squadStatus'
  | 'info'
  | 'homegrown'
  | 'transferStatus';

/** The header FM uses for each column, plus other names it goes by, the most exact first. */
export const COLUMNS: Record<ColumnKey, { label: string; aliases: string[]; required?: boolean }> =
  {
    name: { label: 'Player', aliases: ['player', 'name'], required: true },
    position: { label: 'Position', aliases: ['position', 'positions', 'pos'], required: true },
    age: { label: 'Age', aliases: ['age', 'dob', 'date of birth'], required: true },
    bestPosition: { label: 'Best Pos', aliases: ['best pos', 'best position'] },
    nationality: { label: 'Nation', aliases: ['nation', 'nationality', 'nat'] },
    ability: { label: 'Ability', aliases: ['ability'] },
    potential: { label: 'Potential', aliases: ['potential'] },
    contractExpires: { label: 'Expires', aliases: ['expires', 'contract expires', 'contract end'] },
    squadStatus: {
      label: 'Playing Time',
      aliases: ['playing time', 'agreed playing time', 'squad status'],
    },
    info: { label: 'Inf', aliases: ['inf'] },
    homegrown: {
      label: 'Home-Grown Status',
      aliases: [
        'home-grown status',
        'home grown status',
        'homegrown status',
        'home-grown',
        'homegrown',
        'hgs',
      ],
    },
    transferStatus: {
      label: 'Transfer Status',
      aliases: ['transfer status', 'transfer', 'loan status', 'status'],
    },
  };

const COLUMN_KEYS = Object.keys(COLUMNS) as ColumnKey[];

export interface ImportIssue {
  /** 1-based row in the export, not counting the header. */
  row: number;
  player?: string;
  column?: ColumnKey;
  value?: string;
  message: string;
  /** Skipped rows aren't imported; other issues just leave one field blank. */
  skipped: boolean;
}

export interface SquadImport<P extends ImportedPlayer = ImportedPlayer> {
  format: ExportFormat;
  players: P[];
  /** Columns found, by key, with the header text the export used. */
  found: Partial<Record<ColumnKey, string>>;
  /** Useful columns the view doesn't have. */
  missing: ColumnKey[];
  issues: ImportIssue[];
  dateOrder: DateOrder;
  /** True when the headers weren't above their own values and had to be lined up. */
  headersMoved: boolean;
}

export const normalise = (header: string) => header.toLowerCase().replace(/\s+/g, ' ').trim();

const keyOf = (header: string) =>
  COLUMN_KEYS.find((k) => COLUMNS[k].aliases.includes(normalise(header)));

/** Playing Time values, which would otherwise pass for a player's name. */
const PLAYING_TIME =
  /^(star player|important player|regular starter|squad player|impact sub|fringe player|(emergency )?backup|(breakthrough|hot|future) prospect|decent young player|youngster|not needed|surplus to requirements|(first-choice|cup) goalkeeper)$/i;

export const noValue = (value: string | undefined) => isBlank(value) || isUnknown(value);

const isWords = (value: string) => /\p{L}{2}/u.test(value) && !/\d/.test(value);

/** What a value in each column looks like, to tell whether the headers are above their own values. */
const LOOKS_RIGHT: Record<ColumnKey, (value: string) => boolean> = {
  name: (v) => isWords(v) && !PLAYING_TIME.test(v) && !parsePositions(v).codes.length,
  position: (v) => parsePositions(v).codes.length > 0,
  age: (v) => parseAge(v) !== null,
  bestPosition: (v) => parsePositions(v).codes.length === 1,
  nationality: (v) => isWords(v) && !PLAYING_TIME.test(v) && !parsePositions(v).codes.length,
  ability: (v) => parseStars(v) !== null,
  potential: (v) => parseStars(v) !== null,
  contractExpires: (v) => dateParts(v) !== null,
  squadStatus: (v) => PLAYING_TIME.test(v),
  info: (v) => /^\p{L}{2,4}$/u.test(v),
  homegrown: (v) => parseHomegrown(v) !== undefined,
  transferStatus: (v) => parseTransferStatus(v) !== undefined,
};

/** An attribute, or its range for a player who isn't fully scouted: "14" or "12-16". */
const isAttribute = (value: string) => /^\d+(\s*-\s*\d+)?$/.test(value);

/**
 * Headers that can also stand for something else, and the values that give it
 * away: Pos and Nat are the Positioning and Natural Fitness attributes too, and
 * a date of birth doesn't always come with the age.
 */
const SHARED_HEADERS: Record<string, (value: string) => boolean> = {
  pos: isAttribute,
  nat: isAttribute,
  dob: (v) => parseAge(v) === null,
  'date of birth': (v) => parseAge(v) === null,
};

function checkFor(header: string): ColumnCheck | undefined {
  const key = keyOf(header);
  if (!key) return undefined;
  const isOther = SHARED_HEADERS[normalise(header)];
  return (value) => {
    if (noValue(value)) return COLUMNS[key].required && !isOther ? false : null;
    return isOther?.(value) ? null : LOOKS_RIGHT[key](value);
  };
}

/**
 * The column to read a field from. When several headers name it, one whose
 * values look right wins, then the more exact header, then the first.
 */
function pickColumn(key: ColumnKey, headers: string[], rows: string[][]): number | undefined {
  const candidates = headers.flatMap((printed, i) => {
    if (keyOf(printed) !== key) return [];
    const header = normalise(printed);
    const values = rows.map((row) => row[i] ?? '').filter((value) => !noValue(value));
    const isOther = SHARED_HEADERS[header];
    if (isOther && values.length && values.every(isOther)) return [];
    const right = values.filter(LOOKS_RIGHT[key]).length;
    const fits = right > 0 && right * 2 >= values.length;
    return [{ i, fits, rank: COLUMNS[key].aliases.indexOf(header) }];
  });
  return candidates.sort((a, b) => Number(b.fits) - Number(a.fits) || a.rank - b.rank)[0]?.i;
}

/** FM24 can print a name as "Name - Pick Player" or "Name - Name". */
function cleanName(name: string): string {
  const [, picked] = /^(.+) - Pick Player$/.exec(name) ?? [];
  if (picked) return picked;
  const half = name.slice(0, (name.length - 3) / 2);
  return half && name === `${half} - ${half}` ? half : name;
}

/** An export's table with each header above its own values. */
export interface Sheet extends RawTable {
  /** True when the headers had to be lined up. */
  headersMoved: boolean;
}

export function readSheet(input: string): Sheet {
  if (!input.trim()) throw new ImportError('The export is empty.');
  const { format, headers: printed, rows } = readTable(input);
  const { headers, moved: headersMoved } = alignHeaders(printed, rows, checkFor);
  return { format, headers, rows, headersMoved };
}

/**
 * Reads an FM squad view (web page, text or CSV, any column order and set),
 * including exports whose headers are printed in a different order from the players.
 */
export function parseSquad(input: string | Sheet): SquadImport {
  return readPlayers(
    typeof input === 'string' ? readSheet(input) : input,
    (names) => names,
    (player) => player,
  );
}

/**
 * Reads the players out of any FM view. `tidyNames` gets every name, in row order,
 * and `finish` adds what the kind of view has beside a squad's columns.
 */
export function readPlayers<P extends ImportedPlayer>(
  { format, headers, rows, headersMoved }: Sheet,
  tidyNames: (names: string[]) => string[],
  finish: (player: ImportedPlayer, row: string[]) => P,
): SquadImport<P> {
  const index: Partial<Record<ColumnKey, number>> = {};
  const found: Partial<Record<ColumnKey, string>> = {};
  for (const key of COLUMN_KEYS) {
    const i = pickColumn(key, headers, rows);
    if (i === undefined) continue;
    index[key] = i;
    found[key] = headers[i];
  }

  const missing = COLUMN_KEYS.filter((k) => index[k] === undefined);
  const missingRequired = missing.filter((k) => COLUMNS[k].required);
  if (missingRequired.length) {
    const labels = missingRequired.map((k) => COLUMNS[k].label);
    const names =
      labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)}`;
    const columns = labels.length === 1 ? 'column. Add it' : 'columns. Add them';
    throw new ImportError(
      `The export has no ${names} ${columns} to the view in FM and export again.`,
    );
  }
  if (!rows.length) throw new ImportError('The export has no players.');

  const cell = (row: string[], key: ColumnKey) =>
    index[key] === undefined ? undefined : row[index[key]!];
  const dateOrder = guessDateOrder(rows.map((r) => cell(r, 'contractExpires') ?? ''));
  const issues: ImportIssue[] = [];
  const players: P[] = [];
  const names = tidyNames(rows.map((row) => cleanName(cell(row, 'name') ?? '')));

  for (const [i, row] of rows.entries()) {
    const rowNo = i + 1;
    const name = names[i];
    const skip = (column: ColumnKey, message: string) =>
      issues.push({
        row: rowNo,
        player: name || undefined,
        column,
        value: cell(row, column),
        message,
        skipped: true,
      });
    const unread: ColumnKey[] = [];
    const blankField = (column: ColumnKey, message: string) => {
      unread.push(column);
      issues.push({
        row: rowNo,
        player: name,
        column,
        value: cell(row, column),
        message,
        skipped: false,
      });
    };

    if (isBlank(name)) {
      skip('name', 'No player name.');
      continue;
    }
    const age = parseAge(cell(row, 'age') ?? '');
    if (age === null) {
      skip('age', 'Age is not a number.');
      continue;
    }
    const listed = parsePositions(cell(row, 'position') ?? '');
    if (!listed.codes.length) {
      skip('position', 'Position could not be read.');
      continue;
    }
    if (listed.unread.length) {
      blankField(
        'position',
        `Could not read ${listed.unread.join(', ')}. The other positions were kept.`,
      );
    }

    const positions: Partial<Record<PositionCode, Familiarity>> = {};
    for (const code of listed.codes) positions[code] = 3;
    const bestRaw = cell(row, 'bestPosition');
    if (!noValue(bestRaw)) {
      const best = parsePositions(bestRaw!);
      if (best.codes.length === 1 && !best.unread.length) positions[best.codes[0]] = 4;
      else
        blankField(
          'bestPosition',
          'Best position could not be read, so no position is marked Natural.',
        );
    }

    const player: ImportedPlayer = { name, age, positions };

    const nation = cell(row, 'nationality');
    if (!noValue(nation)) player.nationality = nation;

    for (const key of ['ability', 'potential'] as const) {
      const raw = cell(row, key);
      if (noValue(raw)) continue;
      const stars = parseStars(raw!);
      if (stars) player[key] = stars;
      else blankField(key, `${COLUMNS[key].label} could not be read as stars.`);
    }

    const expiresRaw = cell(row, 'contractExpires');
    if (!noValue(expiresRaw)) {
      const date = parseDate(expiresRaw!, dateOrder);
      if (date) player.contractExpires = date;
      else blankField('contractExpires', 'Contract expiry is not a date.');
    }

    const status = cell(row, 'squadStatus');
    if (!noValue(status)) player.squadStatus = status;
    const info = cell(row, 'info');
    if (!noValue(info)) player.info = info;

    const hgRaw = cell(row, 'homegrown');
    if (hgRaw !== undefined && !isUnknown(hgRaw)) {
      const hg = parseHomegrown(hgRaw);
      if (hg !== undefined) player.homegrown = hg;
      else blankField('homegrown', 'Home-grown status could not be read.');
    } else {
      // The Inf column shows one flag only, so anything else says nothing about it.
      const flag = info?.trim().toUpperCase();
      if (flag === 'HGC') player.homegrown = 'club';
      else if (flag === 'HGN') player.homegrown = 'nation';
    }

    const tsRaw = cell(row, 'transferStatus');
    if (tsRaw !== undefined && !isUnknown(tsRaw)) {
      const ts = parseTransferStatus(tsRaw);
      if (ts !== undefined) player.transferStatus = ts;
      else blankField('transferStatus', 'Transfer status could not be read.');
    } else if (info?.trim().toUpperCase() === 'LST') {
      // Inf shows one flag only, so its absence says nothing.
      player.transferStatus = 'transfer-listed';
    }

    if (unread.length) player.unread = unread;
    players.push(finish(player, row));
  }

  // Re-imports match players by name, so the same name twice needs a look.
  const seen = new Map<string, number>();
  players.forEach((p) => seen.set(p.name, (seen.get(p.name) ?? 0) + 1));
  for (const [name, count] of seen) {
    if (count > 1)
      issues.push({
        row: 0,
        player: name,
        column: 'name',
        message: `${count} players are called ${name}. Check them after importing.`,
        skipped: false,
      });
  }

  return { format, players, found, missing, issues, dateOrder, headersMoved };
}

/**
 * FM's Home-Grown Status, e.g. "Trained at club (0-21)", "Trained in nation
 * (15-21)" or "-". Club wins when both are named. Undefined if unreadable.
 */
export function parseHomegrown(raw: string): Homegrown | null | undefined {
  const text = raw.trim().toLowerCase();
  if (isBlank(raw) || text === '-' || text === 'none' || text === 'no' || text.startsWith('not '))
    return null;
  if (/club/.test(text)) return 'club';
  if (/nation|country|association/.test(text)) return 'nation';
  return undefined;
}

/**
 * FM's Transfer Status, e.g. "Transfer Listed", "Listed for Loan", "On Loan",
 * "Not for Sale" or "-". Undefined if unreadable.
 */
export function parseTransferStatus(raw: string): TransferStatus | null | undefined {
  const text = raw.trim().toLowerCase();
  if (
    isBlank(raw) ||
    /^(-|none|no|available)$/.test(text) ||
    /^not\b|unavailable|^any\b/.test(text)
  )
    return null;
  if (/loan list|listed for loan|available for loan|loan-listed/.test(text)) return 'loan-listed';
  if (/transfer list|listed for transfer|^listed$|transfer-listed/.test(text))
    return 'transfer-listed';
  if (/on loan|loaned|out on loan/.test(text)) return 'loaned-out';
  if (/leav|agreed|pre-contract|signed for|sold/.test(text)) return 'leaving';
  if (/new signing|arriving|joining|signed/.test(text)) return 'new-signing';
  return undefined;
}
