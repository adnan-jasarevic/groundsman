import { Player, SaveFile, TransferStatus } from './models';
import { contractState } from './projection';

/**
 * Statuses that are over once the season is: the loan has ended, the signing is
 * no longer new, and whoever was leaving has left. A listing stands until it's changed.
 */
const ONE_SEASON: TransferStatus[] = ['loaned-out', 'leaving', 'new-signing'];

export function endsWithSeason(player: Player): boolean {
  return !!player.transferStatus && ONE_SEASON.includes(player.transferStatus);
}

/** A player some seasons on, going by the calendar alone. FM's values behind hand edits move along. */
export function movedOn(player: Player, seasons: number): Player {
  if (seasons <= 0) return player;
  const next: Player = { ...player, age: player.age + seasons };
  if (endsWithSeason(next)) delete next.transferStatus;
  if (!player.fm) return next;
  const fm = { ...player.fm };
  if (fm.age !== undefined) fm.age += seasons;
  if (fm.transferStatus && ONE_SEASON.includes(fm.transferStatus)) fm.transferStatus = null;
  // Both sides can have come to the same: nothing is edited any more.
  if (fm.transferStatus !== undefined && fm.transferStatus === (next.transferStatus ?? null)) {
    delete fm.transferStatus;
  }
  if (Object.keys(fm).length) next.fm = fm;
  else delete next.fm;
  return next;
}

/** What a new season does to the players no export says anything about. */
export interface SeasonTurn {
  /** How many seasons on. */
  years: number;
  /** False when the user says it only corrects the season. The lists below are then what would have happened. */
  applied: boolean;
  /** Squad players who get older by themselves. */
  aged: Player[];
  /** Shortlist targets, who do too. */
  targets: Player[];
  /** Loaned out last season. */
  back: Player[];
  /** New signings last season. */
  settled: Player[];
  /** Marked as leaving. */
  gone: Player[];
  /** Marked as leaving, but still in the export. */
  stayed: Player[];
}

export function newTurn(years: number, applied: boolean, targets: Player[]): SeasonTurn {
  return { years, applied, aged: [], targets, back: [], settled: [], gone: [], stayed: [] };
}

/** Lists a player whose status ends with the season under what becomes of it. */
export function noteEnded(turn: SeasonTurn, player: Player, leavers: Player[]): void {
  if (!endsWithSeason(player)) return;
  if (player.transferStatus === 'loaned-out') turn.back.push(player);
  else if (player.transferStatus === 'new-signing') turn.settled.push(player);
  else leavers.push(player);
}

export interface TurnLine {
  text: string;
  names: string;
}

/** What a new season does in words, a line for each kind of change. `who` names the squad players: one, then several. */
export function turnLines(turn: SeasonTurn, who: [string, string]): TurnLine[] {
  const older = [
    count(turn.aged.length, ...who),
    count(turn.targets.length, 'shortlist target', 'shortlist targets'),
  ].filter(Boolean);
  const years = turn.years === 1 ? 'A year' : `${turn.years} years`;
  return [
    ...(older.length ? [{ text: `${years} older: ${older.join(' and ')}.`, names: '' }] : []),
    ...namesLine('Back from last season’s loan: ', turn.back),
    ...namesLine('Marked as leaving, so they go: ', turn.gone),
    ...namesLine('Marked as leaving, but still in this export, so they stay: ', turn.stayed),
    ...namesLine('No longer a new signing: ', turn.settled),
  ];
}

/** A line that names players, or none when there is nobody to name. */
export function namesLine(text: string, players: Player[]): TurnLine[] {
  return players.length ? [{ text, names: players.map((p) => p.name).join(', ') }] : [];
}

/** "1 shortlist target", "3 shortlist targets", or nothing for none. */
function count(n: number, one: string, many: string): string {
  return n ? `${n} ${n === 1 ? one : many}` : '';
}

export interface NextSeason {
  save: SaveFile;
  turn: SeasonTurn;
  /** Transfer listed, but nobody said they were sold. */
  listed: Player[];
  /** Contract over by then. They stay until the user says otherwise. */
  expired: Player[];
}

/** The save a season on, without an export to say how the squad has changed. */
export function nextSeason(save: SaveFile): NextSeason {
  const season = save.currentSeason + 1;
  const shortlist = save.shortlist.map((t) => movedOn(t, 1));
  const turn = newTurn(1, true, shortlist);
  for (const player of save.players) {
    noteEnded(turn, player, turn.gone);
    if (player.transferStatus !== 'leaving') turn.aged.push(movedOn(player, 1));
  }
  const players = turn.aged;
  return {
    save: { ...save, currentSeason: season, players, shortlist },
    turn,
    listed: players.filter((p) => p.transferStatus === 'transfer-listed'),
    expired: players.filter((p) => contractState(p, season, save.seasonStyle, season) === 'left'),
  };
}
