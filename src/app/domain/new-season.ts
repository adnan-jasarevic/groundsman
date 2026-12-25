import { Player, TransferStatus } from './models';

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
