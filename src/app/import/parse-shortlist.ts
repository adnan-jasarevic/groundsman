import { fmName } from '../domain/manual-edits';
import { SaveFile } from '../domain/models';
import { looseKey, nameKey } from './match-names';
import {
  ColumnKey,
  COLUMNS,
  ImportedPlayer,
  normalise,
  noValue,
  readPlayers,
  readSheet,
  Sheet,
  SquadImport,
} from './parse-squad';

/** A player as read from an FM shortlist. Their contract is with the club they are at now. */
export interface ImportedTarget extends ImportedPlayer {
  /** The club that owns them, so not the one they are on loan at. */
  club?: string;
  /** As FM prints it, e.g. "€4.5M" or "€3M - €4.2M". */
  askingPrice?: string;
  /** As FM prints it, e.g. "€25K p/w". */
  wage?: string;
  /** FM says they have no club, where a blank Club alone can just be a gap. */
  freeAgent?: boolean;
}

export interface ShortlistImport extends SquadImport<ImportedTarget> {
  /** Useful columns the view doesn't have, as FM calls them. */
  lacks: string[];
  /** The view has FM's scouting recommendation, which squad views don't. */
  scouted: boolean;
}

/** FM's headers for a price, the best one first. Each row takes the first with a value. */
const PRICE = ['asking price', 'min ap', 'transfer value', 'value'];

const RECOMMENDATION = ['rec', 'rec.', 'recommendation'];

/** The squad's columns that say something about a target too. */
const TARGET_COLUMNS: ColumnKey[] = [
  'bestPosition',
  'nationality',
  'ability',
  'potential',
  'contractExpires',
];

/** Reads an FM shortlist or player search, in the same formats as a squad. */
export function parseShortlist(input: string | Sheet): ShortlistImport {
  const sheet = typeof input === 'string' ? readSheet(input) : input;
  const headers = sheet.headers.map(normalise);
  const columns = (names: string[]) =>
    names.flatMap((name) => headers.flatMap((header, i) => (header === name ? [i] : [])));
  const valueIn = (indexes: number[], row: string[]) =>
    indexes.map((i) => row[i]).find((value) => !noValue(value));

  const club = columns(['club']);
  const owner = columns(['on loan from']);
  const price = columns(PRICE);
  const wage = columns(['wage', 'salary']);
  const division = columns(['division']);
  const clubs = sheet.rows.flatMap((row) => valueIn(club, row) ?? []);
  const withDivision = clubs.length >= FEW && clubs.every((name) => name.includes(' - '));
  const clubOf = (row: string[]) => {
    const name = valueIn(owner, row) ?? valueIn(club, row);
    // Some FM24 views print "Club - Division".
    const suffix = ` - ${valueIn(division, row)}`;
    if (name?.endsWith(suffix)) return name.slice(0, -suffix.length);
    return withDivision ? name?.split(' - ')[0] : name;
  };

  const read = readPlayers(sheet, tidyNames, (player, row) => {
    const target: ImportedTarget = { ...player };
    const theirs = clubOf(row);
    if (theirs) target.club = theirs;
    else if (player.info?.toUpperCase() === 'FRA') {
      target.freeAgent = true;
      delete target.contractExpires;
    }
    const askingPrice = valueIn(price, row);
    if (askingPrice) target.askingPrice = askingPrice;
    const pay = valueIn(wage, row);
    if (pay) target.wage = pay;
    return target;
  });

  return {
    ...read,
    issues: read.issues.filter((i) => i.column !== 'homegrown' && i.column !== 'transferStatus'),
    lacks: [
      ...TARGET_COLUMNS.filter((key) => read.missing.includes(key)).map((k) => COLUMNS[k].label),
      ...(club.length ? [] : ['Club']),
      ...(price.length ? [] : ['Asking Price or Transfer Value']),
      ...(wage.length ? [] : ['Wage']),
    ],
    scouted: headers.some((header) => RECOMMENDATION.includes(header)),
  };
}

/** Fewer rows than this don't show a pattern. */
const FEW = 3;

/**
 * Players FM has no name for print as "- -", and some FM24 searches print
 * "Name - English". Hyphens in real names have no spaces around them.
 */
function tidyNames(printed: string[]): string[] {
  const names = printed.map((name) => (/^[\s-]*$/.test(name) ? '' : name));
  const nationality = / - \p{L}[\p{L}\s'’-]*$/u;
  const known = names.filter((name) => name);
  const ending = known.filter((name) => nationality.test(name)).length;
  if (known.length < FEW || ending < known.length * 0.9) return names;
  return names.map((name) => name.replace(nationality, ''));
}

/**
 * Whether a file is more likely a shortlist than a squad. Squads can hold players
 * from other clubs, on loan or just signed, so when in doubt it's a squad.
 */
export function looksLikeShortlist(file: ShortlistImport, save: SaveFile | null): boolean {
  const { players } = file;
  const counts = new Map<string, number>();
  for (const { club } of players) {
    if (club) counts.set(looseKey(club), (counts.get(looseKey(club)) ?? 0) + 1);
  }
  const [top = ['', 0]] = [...counts].sort((a, b) => b[1] - a[1]);
  if (save) {
    const mine = new Set(save.players.map((p) => nameKey(fmName(p))));
    const known = players.filter((p) => mine.has(nameKey(p.name))).length;
    if (known * 3 >= players.length || top[0] === looseKey(save.club)) return false;
  }
  if (file.scouted) return true;
  const named = [...counts.values()].reduce((sum, n) => sum + n, 0);
  return counts.size >= FEW && (named - top[1]) * 3 > players.length;
}
