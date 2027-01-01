/**
 * A position's tiers: player ids in order, the starter first. A tier left open
 * above someone holds GAP in place of an id. Open tiers at the end are never
 * stored, so a position without gaps is a plain list of its players.
 */
export const GAP = '';

export const MIN_TIERS = 2;
export const MAX_TIERS = 5;

export function isGap(id: string | undefined): boolean {
  return id === undefined || id === GAP;
}

/** The players in a position, without its open tiers. */
export function playersOf(ids: string[]): string[] {
  return ids.filter((id) => id !== GAP);
}

/** Drops the open tiers at the end. */
export function trimTiers(ids: string[]): string[] {
  let end = ids.length;
  while (end > 0 && isGap(ids[end - 1])) end--;
  return ids.slice(0, end);
}

/**
 * Takes players out. Everyone below moves up one tier, and so does an open
 * tier below; open tiers above stay where they are.
 */
export function without(ids: string[], gone: (id: string) => boolean): string[] {
  return trimTiers(ids.filter((id) => id === GAP || !gone(id)));
}

/** The first open tier: a gap, or the one after the last player. */
export function firstOpen(ids: string[]): number {
  const gap = ids.indexOf(GAP);
  return gap < 0 ? ids.length : gap;
}

/** The lowest open tier of a position this many tiers deep, or -1 when it's full. */
export function lastOpen(ids: string[], tiers: number): number {
  let tier = tiers - 1;
  while (tier >= 0 && !isGap(ids[tier])) tier--;
  return tier;
}

/**
 * Puts a player at a tier. An open tier is simply filled and nobody else moves,
 * so the tiers above, or the one the player came from, can stay open. At a
 * filled tier everyone from there moves down one, as far as the next open tier.
 * The list can end up one longer than it was.
 */
export function putAt(ids: string[], playerId: string, tier: number): string[] {
  const from = ids.indexOf(playerId);
  if (from === tier) return trimTiers(ids);
  const next = [...ids];
  if (isGap(ids[tier])) {
    if (from >= 0) next[from] = GAP;
    while (next.length < tier) next.push(GAP);
    next[tier] = playerId;
    return trimTiers(next);
  }
  if (from >= 0 && from < tier) {
    // Moving down past others: they each move up one.
    next.splice(from, 1);
  } else {
    if (from >= 0) next[from] = GAP;
    const gap = next.indexOf(GAP, tier);
    if (gap >= 0) next.splice(gap, 1);
  }
  next.splice(tier, 0, playerId);
  return trimTiers(next);
}

/** Closes open tiers, the lowest first, until the players fit; past that the last ones are cut. */
export function fitTiers(ids: string[], tiers: number): string[] {
  const next = [...ids];
  while (next.length > tiers && next.includes(GAP)) next.splice(next.lastIndexOf(GAP), 1);
  return trimTiers(next.slice(0, tiers));
}

/** What an open tier says. */
export function openText(tier: number): string {
  return tier === 0 ? 'No starter' : tier === 1 ? 'No backup' : 'Open';
}
