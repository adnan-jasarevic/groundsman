import { fmName, fmValue } from '../domain/manual-edits';
import { Player } from '../domain/models';
import { fold } from '../ui/fold';
import { ImportedPlayer } from './parse-squad';

/**
 * A name as it is compared: accents in one Unicode form, and without quote
 * marks, which exports write and drop in different ways.
 */
export function nameKey(name: string): string {
  return name.normalize('NFC').replace(/"/g, '');
}

/** A name as people type it: accents, capitals and spacing don't count. */
export function looseKey(name: string): string {
  return fold(nameKey(name)).replace(/\s+/g, ' ').trim();
}

export interface RowMatches {
  /** The stored player each row belongs to. Rows without one are new, or left out. */
  stored: Map<ImportedPlayer, Player>;
  /** Rows of players the user removed by hand. */
  removed: Set<ImportedPlayer>;
}

/** More people than this with one name are matched in order: trying every way takes too long. */
const MOST_NAMESAKES = 6;
const NOT_THEM = 1000;
/** A namesake in another team needs to fit this much better: a birthday or a new position isn't enough. */
const OTHER_TEAM = 6;

/**
 * Finds the stored player for each export row by name. Between namesakes the
 * closest by age and positions go together, whatever order the rows are in.
 * Someone whose age or positions can't be the stored player's is a different
 * person with their name, also when each side has only one.
 *
 * The save knows removed players by name only, so rows go to the players still
 * in the squad first, and each removal leaves out one of the rows left over.
 * If nothing tells those apart, the oldest is taken to be the removed one.
 *
 * A player typed in by hand may lack the accents, so one who looks like a row
 * nobody else took is that player.
 */
export function matchRows(
  rows: ImportedPlayer[],
  players: Player[],
  removed: string[],
  /** Names with a row that couldn't be read. */
  skipped: string[],
  /** How many seasons later than the save the export is said to be. */
  seasons = 0,
  /** Whether a player is in the team the export is about. */
  inTeam: (player: Player) => boolean = () => true,
): RowMatches {
  const out: RowMatches = { stored: new Map(), removed: new Set() };
  const rowsBy = groupBy(rows, (r) => nameKey(r.name));
  const playersBy = groupBy(players, (p) => nameKey(fmName(p)));
  const removedBy = groupBy(removed, nameKey);
  const skippedKeys = new Set(skipped.map(nameKey));
  const single = [...rowsBy].flatMap(([key, named]): [ImportedPlayer, Player][] => {
    const stored = playersBy.get(key) ?? [];
    return named.length === 1 && stored.length === 1 ? [[named[0], stored[0]]] : [];
  });
  const years = usualYears(single, seasons);
  const cost = (r: ImportedPlayer, p: Player) => distance(r, p) + (inTeam(p) ? 0 : OTHER_TEAM);

  for (const [key, named] of rowsBy) {
    const stored = playersBy.get(key) ?? [];
    const removals = removedBy.get(key)?.length ?? 0;
    // Someone else with this name isn't accounted for, so a row may be theirs.
    const others = removals > 0 || skippedKeys.has(key);
    const fits = (r: ImportedPlayer, p: Player) =>
      samePerson(r, p, years) && (!others || couldBe(r, p));
    for (const [row, player] of closest(named, stored, fits, cost)) out.stored.set(row, player);
  }

  const taken = new Set(out.stored.values());
  const unread = new Set(skipped.map(looseKey));
  const typed = players.filter((p) => p.added && !taken.has(p) && !unread.has(looseKey(fmName(p))));
  const left = rows.filter((r) => !out.stored.has(r));
  for (const [row, player] of matchTargets(left, typed, cost)) {
    if (looksLike(row, player)) out.stored.set(row, player);
  }

  for (const [key, named] of rowsBy) {
    named
      .filter((r) => !out.stored.has(r))
      .sort((a, b) => b.age - a.age || inOrder(a, b))
      .slice(0, removedBy.get(key)?.length ?? 0)
      .forEach((r) => out.removed.add(r));
  }
  return out;
}

/**
 * Finds the shortlist target each row may be. Targets are typed in by hand, so
 * accents and capitals don't count. The user has the last word on every match.
 */
export function matchTargets(
  rows: ImportedPlayer[],
  targets: Player[],
  costOf: (row: ImportedPlayer, target: Player) => number = distance,
): Map<ImportedPlayer, Player> {
  const byName = groupBy(targets, (t) => looseKey(fmName(t)));
  const pairs = rows.flatMap((row) =>
    (byName.get(looseKey(row.name)) ?? []).map((target) => ({ row, target, d: costOf(row, target) })),
  );
  const out = new Map<ImportedPlayer, Player>();
  const taken = new Set<Player>();
  for (const { row, target } of pairs.sort((a, b) => a.d - b.d || inOrder(a.row, b.row))) {
    if (out.has(row) || taken.has(target)) continue;
    out.set(row, target);
    taken.add(target);
  }
  return out;
}

/** Whether a row and a target with the same name look like one person: a shared position and about the same age. */
export function looksLike(row: ImportedPlayer, target: Player): boolean {
  return sharedPositions(row, target) > 0 && Math.abs(row.age - (fmValue(target, 'age') as number)) <= 2;
}

/**
 * Finds whose each row of a shortlist export is: a target's, or a player's who is
 * at the club already. Rows without anyone are new. Only someone who looks like
 * the row can be them, so another person with their name stays apart.
 */
export function matchShortlist<R extends ImportedPlayer & { club?: string }>(
  rows: R[],
  targets: Player[],
  players: Player[],
): Map<R, Player> {
  const byName = groupBy([...targets, ...players], (p) => looseKey(fmName(p)));
  const isThem = (row: R, p: Player) => {
    // FM writes its own players the same way every time; only names typed in by hand can be off.
    if (!p.target && !p.added && nameKey(row.name) !== nameKey(fmName(p))) return false;
    // Positions that couldn't be read say nothing.
    if (!row.unread?.includes('position')) return looksLike(row, p);
    return looksLike({ ...row, positions: fmValue(p, 'positions') as Player['positions'] }, p);
  };
  // Between namesakes who are otherwise alike, the spelling and the club tell who is who.
  const cost = (row: R, p: Player) =>
    distance(row, p) +
    (nameKey(row.name) === nameKey(fmName(p)) ? 0 : 0.2) +
    (row.club && p.club && looseKey(row.club) !== looseKey(p.club) ? 0.3 : 0);
  return new Map(
    [...groupBy(rows, (r) => looseKey(r.name))].flatMap(([key, named]) =>
      closest(named, byName.get(key) ?? [], isThem, cost),
    ),
  );
}

/** The pairs that fit best taken together, not one by one: at 22 and 23, both can have turned a year older. */
function closest<R extends ImportedPlayer>(
  named: R[],
  stored: Player[],
  fits: (row: R, player: Player) => boolean,
  costOf: (row: R, player: Player) => number = distance,
): [R, Player][] {
  if (named.length > MOST_NAMESAKES || stored.length > MOST_NAMESAKES) {
    return stored
      .slice(0, named.length)
      .map((p, i): [R, Player] => [named[i], p])
      .filter(([r, p]) => fits(r, p));
  }
  const rows = [...named].sort(inOrder);
  const costs = rows.map((r) =>
    stored.map((p) => (fits(r, p) ? costOf(r, p) : NOT_THEM)),
  );
  let best: { cost: number; picks: number[] } = { cost: Infinity, picks: [] };
  const spare = Math.max(0, rows.length - stored.length);
  const tryRow = (i: number, picks: number[], cost: number, unpaired: number) => {
    if (cost >= best.cost) return;
    if (i === rows.length) {
      best = { cost, picks };
      return;
    }
    stored.forEach((_, j) => {
      if (!picks.includes(j)) tryRow(i + 1, [...picks, j], cost + costs[i][j], unpaired);
    });
    if (unpaired < spare) tryRow(i + 1, [...picks, -1], cost, unpaired + 1);
  };
  tryRow(0, [], 0, 0);
  return best.picks.flatMap((j, i): [R, Player][] =>
    j >= 0 && costs[i][j] < NOT_THEM ? [[rows[i], stored[j]]] : [],
  );
}

/** How badly a row fits a stored player. Age and positions decide; the rest only settles ties. */
function distance(row: ImportedPlayer, p: Player): number {
  const years = row.age - (fmValue(p, 'age') as number);
  const nation = fmValue(p, 'nationality') as string;
  const ability = fmValue(p, 'ability') as number;
  return (
    // Nobody gets younger, so going back costs more than going forward.
    years ** 2 +
    (years < 0 ? 4 : 0) +
    4 * (1 - sharedPositions(row, p)) +
    (row.nationality && nation && row.nationality !== nation ? 0.5 : 0) +
    (row.ability ? Math.abs(row.ability.min - ability) / 50 : 0) +
    ((row.contractExpires ?? null) === fmValue(p, 'contractExpires') ? 0 : 0.01) +
    // FM's own player before one typed in by hand, who stays without a row too.
    (p.added ? 0.001 : 0)
  );
}

/** Birthdays and a season moved on by hand put someone this far off the rest of the squad at most. */
const YEARS_OFF = 2;

/**
 * How much older the squad is in the export than in the save. The save's season
 * may not have been moved on, and the export can be an older one, so the players
 * themselves say. With few of them, the seasons between the two have a say too.
 */
function usualYears(pairs: [ImportedPlayer, Player][], seasons: number): number {
  const years = pairs
    .filter(([row, p]) => sharedPositions(row, p) > 0)
    .map(([row, p]) => row.age - (fmValue(p, 'age') as number));
  years.push(seasons);
  years.sort((a, b) => a - b);
  const low = years[Math.floor((years.length - 1) / 2)];
  const high = years[Math.floor(years.length / 2)];
  return Math.abs(low - seasons) <= Math.abs(high - seasons) ? low : high;
}

/** Whether a row can be the player with its name: a position in common, and as much older as the rest of the squad. */
function samePerson(row: ImportedPlayer, p: Player, years: number): boolean {
  const older = row.age - (fmValue(p, 'age') as number);
  if (Math.abs(older - years) > YEARS_OFF) return false;
  // Positions that couldn't be read say nothing.
  return !!row.unread?.includes('position') || sharedPositions(row, p) > 0;
}

/**
 * Whether a row can be this player at all: a position in common, and no younger
 * than FM had them. A new season makes everyone a year older at once, where FM
 * waits for their birthday, so a year behind can still be them.
 */
function couldBe(row: ImportedPlayer, p: Player): boolean {
  return sharedPositions(row, p) > 0 && (!!p.added || row.age >= (fmValue(p, 'age') as number) - 1);
}

/** Share of their positions, taken together, that both have: 0 to 1. */
function sharedPositions(row: ImportedPlayer, p: Player): number {
  const a = Object.keys(row.positions);
  const b = Object.keys(fmValue(p, 'positions') as Player['positions']);
  return a.filter((code) => b.includes(code)).length / new Set([...a, ...b]).size;
}

/** Any fixed order that doesn't depend on the export's. */
function inOrder(a: ImportedPlayer, b: ImportedPlayer): number {
  const x = JSON.stringify(a);
  const y = JSON.stringify(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return map;
}
