import { fmName, formatValue } from '../domain/manual-edits';
import { formatDate, Player, SaveFile } from '../domain/models';
import { MOST_PLAYERS } from '../state/backup';
import {
  Change,
  changesBetween,
  keepNatural,
  keepStored,
  newId,
  StayingPlayer,
  toPlayer,
} from './import-plan';
import { looseKey, matchShortlist } from './match-names';
import { ImportedTarget } from './parse-shortlist';
import { ColumnKey, ImportedPlayer, ImportIssue } from './parse-squad';

/** What the user picked in the preview. */
export interface ShortlistChoices {
  /** Ids of missing targets to take off the shortlist. Any other id is ignored. */
  remove: ReadonlySet<string>;
}

/** A row of someone who is at the user's club already, so not a target. */
export interface AtClub {
  row: ImportedTarget;
  player: Player;
}

export interface ShortlistPreview {
  arriving: Player[];
  /** Targets in the file, and those whose row couldn't be read (`unread`), who stay as they were. */
  staying: StayingPlayer[];
  /** Targets from an earlier import who aren't in this file. They stay unless the user removes them. */
  missing: Player[];
  /** Targets added by hand who aren't in this file. They always stay. */
  addedKept: Player[];
  atClub: AtClub[];
  /** The shortlist after this import: the targets already on it in their order, then the new ones. */
  shortlist: Player[];
  /** More targets than a backup or the sync takes back, so this mustn't be stored. */
  tooMany: boolean;
}

const NO_CHOICES: ShortlistChoices = { remove: new Set() };

/**
 * Turns the rows of an FM shortlist into the save's targets. A matched target
 * keeps their id, and so their places in the lineups, and everything the user
 * wrote about them. FM's values win over ones typed in by hand, but a gap in the
 * file never costs data: what it doesn't say stays as it is stored.
 */
export function planShortlist(
  rows: ImportedTarget[],
  save: SaveFile,
  issues: ImportIssue[] = [],
  choices: ShortlistChoices = NO_CHOICES,
): ShortlistPreview {
  const skipped = new Set(
    issues.filter((i) => i.skipped && i.player).map((i) => looseKey(i.player!)),
  );
  const matches = matchShortlist(rows, save.shortlist, save.players);
  const usedIds = new Set([...save.players, ...save.shortlist].map((p) => p.id));
  const rowOf = new Map<Player, ImportedTarget>();
  const arriving: Player[] = [];
  const atClub: AtClub[] = [];
  for (const row of rows) {
    const known = matches.get(row);
    if (!known) arriving.push(newTarget(row, newId(row.name, usedIds)));
    else if (save.shortlist.includes(known)) rowOf.set(known, row);
    else atClub.push({ row, player: known });
  }

  const staying: StayingPlayer[] = [];
  const missing: Player[] = [];
  const addedKept: Player[] = [];
  const shortlist: Player[] = [];
  for (const before of save.shortlist) {
    const row = rowOf.get(before);
    const player = row ? updated(before, row) : before;
    if (row) staying.push({ player, changes: targetChanges(before, player) });
    else if (skipped.has(looseKey(fmName(before)))) {
      staying.push({ player, changes: [], unread: true });
    } else if (before.imported) {
      missing.push(before);
      if (choices.remove.has(before.id)) continue;
    } else addedKept.push(before);
    shortlist.push(player);
  }
  shortlist.push(...arriving);

  return {
    arriving,
    staying,
    missing,
    addedKept,
    atClub,
    shortlist,
    tooMany: shortlist.length > MOST_PLAYERS,
  };
}

function newTarget(row: ImportedTarget, id: string): Player {
  return { ...toPlayer(ownDetails(row), id), target: true, imported: true, ...clubDetails(row) };
}

/** A target with what the file says about them. One added by hand still counts as that. */
function updated(before: Player, row: ImportedTarget): Player {
  const player = toPlayer(ownDetails(row), before.id, before);
  const unknown = new Set<ColumnKey>(row.unread);
  for (const key of ['ability', 'potential', 'nationality'] as const) {
    if (!row[key]) unknown.add(key);
  }
  keepNatural(player, before);
  keepStored(player, before, unknown);
  // Their name stays as it is, also when the user changed it.
  const next: Player = { ...before, ...player, name: before.name, ...clubDetails(row) };
  // FM shows one value now where it had a range.
  if (player.potentialMax === undefined) delete next.potentialMax;
  // Their contract went with the club they left.
  if (row.freeAgent) {
    delete next.club;
    delete next.clubContract;
  }
  return next;
}

/**
 * The row without what only counts at the club they are at now: their squad,
 * transfer and homegrown status, which would follow them into the squad once signed.
 */
function ownDetails(row: ImportedTarget): ImportedPlayer {
  const { name, age, positions, nationality, ability, potential } = row;
  return { name, age, positions, nationality, ability, potential };
}

/** What the file says about their club and what they would cost, without the gaps. */
function clubDetails(row: ImportedTarget): Partial<Player> {
  const out: Partial<Player> = {};
  for (const key of ['club', 'askingPrice', 'wage'] as const) {
    const value = row[key]?.trim();
    if (value) out[key] = value;
  }
  // Never contractExpires: that is a contract with the user's club.
  if (row.contractExpires) out.clubContract = row.contractExpires;
  return out;
}

function targetChanges(before: Player, after: Player): Change[] {
  const text = (value?: string) => value || 'none';
  const date = (iso?: string) => (iso ? formatDate(iso) : 'none');
  const own: Change[] = [
    { label: 'Club', from: text(before.club), to: text(after.club) },
    { label: 'Contract', from: date(before.clubContract), to: date(after.clubContract) },
    { label: 'Asking price', from: text(before.askingPrice), to: text(after.askingPrice) },
    { label: 'Wage', from: text(before.wage), to: text(after.wage) },
    { label: 'Age', from: formatValue('age', before.age), to: formatValue('age', after.age) },
    { label: 'Nation', from: text(before.nationality), to: text(after.nationality) },
  ];
  return [...own.filter((c) => c.from !== c.to), ...changesBetween(before, after)];
}
