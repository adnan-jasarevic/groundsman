import {
  fieldValue,
  FIELD_LABEL,
  fmName,
  fmValue,
  formatValue,
  sameValue,
  withValue,
} from '../domain/manual-edits';
import {
  FmField,
  FmValues,
  formatDate,
  formatStars,
  Player,
  POSITION_LABEL,
  PositionCode,
  SaveFile,
  SeasonStyle,
} from '../domain/models';
import { endsWithSeason, movedOn } from '../domain/new-season';
import { lastSeason } from '../domain/projection';
import { signed } from '../domain/signed';
import { localDate } from '../state/backup';
import { newSaveId } from '../state/save-storage';
import { looksLike, matchRows, matchTargets, nameKey } from './match-names';
import { ColumnKey, ImportedPlayer, ImportIssue } from './parse-squad';

export interface ImportDetails {
  /** The save's own name, e.g. "Man Utd 2nd go". */
  name: string;
  club: string;
  seasonStyle: SeasonStyle;
  currentSeason: number;
  fileName: string;
}

export interface Change {
  label: string;
  from: string;
  to: string;
}

export interface StayingPlayer {
  player: Player;
  changes: Change[];
  /** Their row couldn't be read, so they stay exactly as they were. */
  unread?: boolean;
}

/** A field the user changed by hand where this export says something else. */
export interface KeptEdit {
  /** "playerId:field", the key ImportChoices.useFm takes. */
  key: string;
  playerId: string;
  name: string;
  field: FmField;
  label: string;
  yours: string;
  fm: string;
  /** True when the user picked FM's value for this import. */
  useFm: boolean;
}

/** What the user picked in the preview. Edits are kept and removals stay unless picked here. */
export interface ImportChoices {
  useFm: ReadonlySet<string>;
  bringBack: ReadonlySet<string>;
  /** The current season of the save after this import. */
  season?: number | null;
  /** A later season only puts a wrong one right, so nobody gets older. */
  sameSeason?: boolean;
  /** By target id: whether they are the player with their name in the export. */
  joined?: ReadonlyMap<string, boolean>;
}

/** A shortlist target with the name of someone in the export who isn't in the squad yet. */
export interface TargetSeen {
  target: Player;
  /** As the export has them. */
  row: ImportedPlayer;
  /** They have joined: off the shortlist and into the squad, places and all. */
  same: boolean;
}

/** What a new season does to the players this export says nothing about. */
export interface SeasonTurn {
  /** How many seasons on. */
  years: number;
  /** False when the user says it only corrects the season. The lists below are then what would have happened. */
  applied: boolean;
  /** Squad players without a row, who get older by themselves. */
  aged: Player[];
  /** Shortlist targets, who do too. */
  targets: Player[];
  /** Loaned out last season, with no newer word from FM. */
  back: Player[];
  /** New signings last season. */
  settled: Player[];
  /** Marked as leaving and not in the export. */
  gone: Player[];
  /** Marked as leaving, but still in the export. */
  stayed: Player[];
}

const NO_CHOICES: ImportChoices = { useFm: new Set(), bringBack: new Set() };

export interface ImportPreview {
  /** Every player the save will hold after the import. */
  players: Player[];
  arriving: Player[];
  staying: StayingPlayer[];
  leaving: Player[];
  /** True when there's no real squad yet to compare against. */
  firstImport: boolean;
  /** Ability shown as a range in FM; the low end is used. */
  abilityRanges: number;
  /** Hand edits where FM says something else. */
  edits: KeptEdit[];
  /** Players added by hand who aren't in the export. They stay. */
  addedKept: Player[];
  /** Players removed by hand who are in the export, by name, and whether they come back. */
  removedSeen: { name: string; back: boolean }[];
  /** FM names of removed players after this import. */
  removed: string[];
  /** Null unless the season moves on and that changes someone the export doesn't. */
  turn: SeasonTurn | null;
  targetsSeen: TargetSeen[];
  /** The shortlist after this import. */
  shortlist: Player[];
}

/**
 * Turns parsed export rows into the save's players. Re-imports match by name
 * (see match-names.ts): a matched player keeps their id, and so their places in
 * the depth chart. A gap in the export never costs data: a skipped row keeps
 * that player as they were, and an unreadable value, a blank rating or a missing
 * column keeps what's already stored.
 *
 * When the save moves on to a later season, everyone the export says nothing
 * about gets older and last season's loans and departures are over.
 */
export function planImport(
  imported: ImportedPlayer[],
  existing: SaveFile | null,
  issues: ImportIssue[] = [],
  choices: ImportChoices = NO_CHOICES,
): ImportPreview {
  const current = existing && !existing.sample ? existing.players : [];
  const removedBefore = existing && !existing.sample ? (existing.removed ?? []) : [];
  const targets = existing && !existing.sample ? existing.shortlist : [];
  const seasonsOn = current.length + targets.length && choices.season ? choices.season - existing!.currentSeason : 0;
  const years = choices.sameSeason ? 0 : Math.max(0, seasonsOn);
  const skipped = new Set(
    issues.filter((i) => i.skipped && i.player).map((i) => nameKey(i.player!)),
  );
  const matches = matchRows(imported, current, removedBefore, [...skipped]);
  const bringBack = new Set([...choices.bringBack].map(nameKey));
  const unreadable = new Map<string, Set<ColumnKey>>();
  for (const i of issues) {
    if (i.skipped || !i.player || !i.column || i.row === 0) continue;
    unreadable.set(i.player, (unreadable.get(i.player) ?? new Set()).add(i.column));
  }
  const shortlist = new Map(targets.map((t) => [t.id, movedOn(t, years)]));
  const targetRows = matchTargets(
    imported.filter((row) => !matches.stored.has(row)),
    [...shortlist.values()],
  );
  const targetsSeen: TargetSeen[] = [];
  const usedIds = new Set([...current, ...targets].map((p) => p.id));
  const arriving: Player[] = [];
  const staying: StayingPlayer[] = [];
  const players: Player[] = [];
  // A column the view doesn't have says nothing about anyone.
  const absent = new Set<ColumnKey>(
    (['ability', 'potential', 'contractExpires', 'squadStatus', 'nationality'] as const).filter(
      (k) => imported.every((r) => r[k] === undefined),
    ),
  );
  const edits: KeptEdit[] = [];
  const removedSeen: { name: string; back: boolean }[] = [];
  const broughtBack = new Set<string>();
  let abilityRanges = 0;

  for (const row of imported) {
    const target = targetRows.get(row);
    const same = !!target && (choices.joined?.get(target.id) ?? looksLike(row, target));
    if (target) targetsSeen.push({ target, row, same });
    if (same) {
      shortlist.delete(target.id);
      if (matches.removed.has(row)) broughtBack.add(nameKey(row.name));
    } else if (matches.removed.has(row)) {
      const back = bringBack.has(nameKey(row.name));
      // One line for a name, also when several who had it were removed.
      if (!removedSeen.some((r) => nameKey(r.name) === nameKey(row.name)))
        removedSeen.push({ name: row.name, back });
      if (!back) continue;
      broughtBack.add(nameKey(row.name));
    }
    if (row.ability && row.ability.max !== row.ability.min) abilityRanges++;
    const stored = matches.stored.get(row);
    const before = stored ? movedOn(stored, years) : same ? asSigned(target, row.name) : undefined;
    let player = toPlayer(row, before?.id ?? newId(row.name, usedIds), before);
    if (before) {
      const unknown = new Set<ColumnKey>([...absent, ...(unreadable.get(row.name) ?? [])]);
      if (!row.ability) unknown.add('ability');
      if (!row.potential) unknown.add('potential');
      keepNatural(player, before);
      keepStored(player, before, unknown);
      if (before.fm) {
        // No homegrown status in this row says nothing about it.
        if (row.homegrown === undefined) unknown.add('homegrown');
        if (row.transferStatus === undefined) unknown.add('transferStatus');
        player = keepEdits(player, before, unknown, choices, edits);
      }
    }
    players.push(player);
    if (stored) staying.push({ player, changes: changesBetween(stored, player) });
    else arriving.push(player);
  }

  // Players whose rows were skipped haven't left, and neither have players
  // added by hand; keep them untouched.
  const leaving: Player[] = [];
  const addedKept: Player[] = [];
  const matched = new Set(matches.stored.values());
  const turn: SeasonTurn = {
    years: seasonsOn,
    applied: years > 0,
    aged: [],
    targets: [...shortlist.values()],
    back: [],
    settled: [],
    gone: [],
    stayed: [],
  };
  for (const [row, before] of matches.stored) {
    // The export's own word on their status counts, not the calendar.
    if (row.transferStatus === undefined) noteEnded(turn, before, turn.stayed);
  }
  for (const before of current) {
    if (matched.has(before)) continue;
    const now = movedOn(before, years);
    const unread = skipped.has(nameKey(fmName(before)));
    if (!before.added && !unread) {
      leaving.push(before);
      continue;
    }
    noteEnded(turn, before, unread ? turn.stayed : turn.gone);
    if (!unread && years > 0 && before.transferStatus === 'leaving') {
      leaving.push(before);
      continue;
    }
    players.push(now);
    turn.aged.push(now);
    if (before.added) addedKept.push(now);
    else staying.push({ player: now, changes: changesBetween(before, now), unread: true });
  }
  const { aged, back, settled, gone, stayed } = turn;
  const turns = seasonsOn > 0 && [aged, turn.targets, back, settled, gone, stayed].some((l) => l.length);

  return {
    players,
    arriving,
    staying,
    leaving,
    firstImport: current.length === 0,
    abilityRanges,
    edits,
    addedKept,
    removedSeen,
    removed: removedBefore.filter((name) => !broughtBack.has(nameKey(name))),
    turn: turns ? turn : null,
    targetsSeen,
    shortlist: [...shortlist.values()],
  };
}

/** Lists a player whose status ends with the season under what becomes of it. */
function noteEnded(turn: SeasonTurn, player: Player, leavers: Player[]): void {
  if (!endsWithSeason(player)) return;
  if (player.transferStatus === 'loaned-out') turn.back.push(player);
  else if (player.transferStatus === 'new-signing') turn.settled.push(player);
  else leavers.push(player);
}

/** A target as a player of the club, under FM's name, which later imports go by. */
function asSigned(target: Player, name: string): Player {
  return { ...signed(target), name };
}

/** The save an import produces: an update of `existing`, or a new save when it's null. */
export function buildSave(preview: ImportPreview, details: ImportDetails, existing: SaveFile | null): SaveFile {
  const club = details.club.trim();
  return {
    id: existing && !existing.sample ? existing.id : newSaveId(),
    name: details.name.trim() || club,
    club,
    shortCode: shortCode(club),
    game: 'FM27',
    seasonStyle: details.seasonStyle,
    currentSeason: details.currentSeason,
    dataAsOf: localDate(),
    dataNote: `Imported from ${details.fileName}`,
    players: preview.players,
    shortlist: preview.shortlist,
    ...(preview.removed.length ? { removed: preview.removed } : {}),
    ...(existing && !existing.sample && existing.rules ? { rules: existing.rules } : {}),
    ...(existing && !existing.sample && existing.formations ? { formations: existing.formations } : {}),
  };
}

/** The export's column behind each field FM fills in. */
const FIELD_COLUMNS: Partial<Record<FmField, ColumnKey[]>> = {
  ability: ['ability'],
  potential: ['potential'],
  contractExpires: ['contractExpires'],
  positions: ['position', 'bestPosition'],
  squadStatus: ['squadStatus'],
  nationality: ['nationality'],
  homegrown: ['homegrown'],
  transferStatus: ['transferStatus'],
};

/**
 * Hand edits win over the export unless the user picked FM's value. An edit
 * FM now agrees with is no longer an edit. Where the export's value couldn't
 * be read, the edit and FM's earlier value both stand.
 */
function keepEdits(
  player: Player,
  before: Player,
  unreadable: Set<ColumnKey> | undefined,
  choices: ImportChoices,
  edits: KeptEdit[],
): Player {
  let next = player;
  const fm: FmValues = {};
  for (const field of Object.keys(before.fm!) as FmField[]) {
    const yours = fieldValue(before, field);
    if (FIELD_COLUMNS[field]?.some((c) => unreadable?.has(c))) {
      next = withValue(next, field, yours);
      (fm as Record<string, unknown>)[field] = before.fm![field];
      continue;
    }
    const fmNow = fieldValue(player, field);
    if (sameValue(field, yours, fmNow)) continue;
    const key = `${before.id}:${field}`;
    const useFm = choices.useFm.has(key);
    edits.push({
      key,
      playerId: before.id,
      name: before.name,
      field,
      label: FIELD_LABEL[field],
      yours: formatValue(field, yours),
      fm: formatValue(field, fmNow),
      useFm,
    });
    if (useFm) continue;
    next = withValue(next, field, yours);
    (fm as Record<string, unknown>)[field] = fmNow;
  }
  if (Object.keys(fm).length) next = { ...next, fm };
  return next;
}

/** Calendar-year leagues end contracts late in the year; split seasons mid-year. */
export function guessSeasonStyle(imported: ImportedPlayer[]): SeasonStyle | undefined {
  const months = imported.flatMap((p) => (p.contractExpires ? [Number(p.contractExpires.slice(5, 7))] : []));
  if (!months.length) return undefined;
  const late = months.filter((m) => m >= 10).length;
  return late > months.length / 2 ? 'calendar' : 'split';
}

/** The earliest season any contract runs out in: usually the current one. */
export function guessCurrentSeason(imported: ImportedPlayer[], style: SeasonStyle): number | undefined {
  const seasons = imported.flatMap((p) => (p.contractExpires ? [lastSeason(p.contractExpires, style)] : []));
  return seasons.length ? Math.min(...seasons) : undefined;
}

/** Up to three letters from the club's words: "Harju Athletic" → "HA". */
export function shortCode(club: string): string {
  const words = club.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

function toPlayer(row: ImportedPlayer, id: string, before?: Player): Player {
  const ability = row.ability?.min ?? 0;
  const potential = row.potential?.min ?? ability;
  const player: Player = {
    id,
    // The stored name stands, however this export writes its accents.
    name: before ? fmName(before) : row.name,
    age: row.age,
    nationality: row.nationality ?? '',
    positions: row.positions,
    ability,
    potential,
  };
  if (before?.known) player.known = before.known;
  if (row.potential && row.potential.max > row.potential.min) player.potentialMax = row.potential.max;
  if (row.contractExpires) player.contractExpires = row.contractExpires;
  if (row.squadStatus) player.squadStatus = row.squadStatus;
  if (row.info) player.info = row.info;
  // Without a status in the export, the one already stored stands.
  const homegrown = row.homegrown === undefined ? before?.homegrown : row.homegrown;
  if (homegrown) player.homegrown = homegrown;
  const transfer = row.transferStatus === undefined ? before?.transferStatus : row.transferStatus;
  if (transfer) player.transferStatus = transfer;
  return player;
}

/**
 * A row with no Natural position says nothing about who is Natural where: Best
 * Pos is blank or not in the view. FM's earlier word stands for the positions it still lists.
 */
function keepNatural(player: Player, before: Player): void {
  if (Object.values(player.positions).includes(4)) return;
  const earlier = fmValue(before, 'positions') as Player['positions'];
  const positions = { ...player.positions };
  for (const code of Object.keys(positions) as PositionCode[]) {
    if (earlier[code] === 4) positions[code] = 4;
  }
  player.positions = positions;
}

/** Where the export doesn't give a value, the stored one stands. */
function keepStored(player: Player, before: Player, columns: Set<ColumnKey>): void {
  if (columns.has('contractExpires')) {
    if (before.contractExpires) player.contractExpires = before.contractExpires;
    else delete player.contractExpires;
  }
  if (columns.has('ability')) player.ability = before.ability;
  if (columns.has('potential')) {
    player.potential = before.potential;
    if (before.potentialMax !== undefined) player.potentialMax = before.potentialMax;
    else delete player.potentialMax;
    // Potential is never below ability, which may have gone up since.
    if (player.potential < player.ability) player.potential = player.ability;
    if (player.potentialMax !== undefined && player.potentialMax <= player.potential) delete player.potentialMax;
  }
  if (columns.has('squadStatus')) {
    if (before.squadStatus) player.squadStatus = before.squadStatus;
    else delete player.squadStatus;
  }
  if (columns.has('nationality')) player.nationality = before.nationality;
  if (columns.has('position') || columns.has('bestPosition')) player.positions = before.positions;
  if (columns.has('homegrown')) {
    if (before.homegrown) player.homegrown = before.homegrown;
    else delete player.homegrown;
  }
  if (columns.has('transferStatus')) {
    if (before.transferStatus) player.transferStatus = before.transferStatus;
    else delete player.transferStatus;
  }
}

function changesBetween(before: Player, after: Player): Change[] {
  const changes: Change[] = [];
  const add = (label: string, from: string, to: string) => {
    if (from !== to) changes.push({ label, from, to });
  };
  const date = (iso?: string) => (iso ? formatDate(iso) : 'none');
  add('Contract', date(before.contractExpires), date(after.contractExpires));
  add('Ability', formatStars(before.ability), formatStars(after.ability));
  add(
    'Potential',
    formatStars(before.potential, before.potentialMax),
    formatStars(after.potential, after.potentialMax),
  );
  add('Status', before.squadStatus ?? 'none', after.squadStatus ?? 'none');
  add('Homegrown', formatValue('homegrown', before.homegrown ?? null), formatValue('homegrown', after.homegrown ?? null));
  add(
    'Transfer status',
    formatValue('transferStatus', before.transferStatus ?? null),
    formatValue('transferStatus', after.transferStatus ?? null),
  );
  add('Positions', positions(before), positions(after));
  return changes;
}

function positions(p: Player): string {
  return (Object.keys(p.positions) as PositionCode[])
    .sort()
    .map((c) => POSITION_LABEL[c])
    .join(', ');
}

function newId(name: string, used: Set<string>): string {
  const base =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'player';
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  used.add(id);
  return id;
}
