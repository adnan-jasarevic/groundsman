import { Player } from './models';

/** A target as a player of the club, without what only mattered while they were wanted. */
export function signed(target: Player): Player {
  const player = { ...target };
  for (const field of TARGET_ONLY) delete player[field];
  return player;
}

const TARGET_ONLY = [
  'target',
  'club',
  'clubContract',
  'priority',
  'askingPrice',
  'wage',
  'note',
  'imported',
] as const;
