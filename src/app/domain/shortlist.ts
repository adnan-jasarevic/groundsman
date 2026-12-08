import { DepthPlan, Formation, FormationSlot, Player, PositionCode, SeasonStyle } from './models';
import { contractState, familiarityFor, isLoanedOut } from './projection';

/** What happens to a player already in a position when the target joins it. */
export type Shift = 'none' | 'down' | 'out';

export interface FitEntry {
  player: Player;
  /** The target himself. */
  him: boolean;
  /** Tier after he joins, from 0 (starter). Beyond the depth chart's tiers when pushed out. */
  tier: number;
  shift: Shift;
}

export interface Fit {
  slot: FormationSlot;
  /** His tier in this position, from 0 (starter). */
  tier: number;
  /** The position's depth with him in it, including players he pushes out. */
  entries: FitEntry[];
}

/** Positions a target can be planned at: Accomplished or Natural. */
export const FIT_FAMILIARITY = 3;

/**
 * Where a target would go in each position of the formation he plays well
 * enough, in a season. Players stronger than him, or as strong, stay ahead in
 * the plan's order; weaker ones drop below him, and the last drop out when
 * the position is full. Players gone by that season don't count.
 */
export function fitsFor(
  target: Player,
  formation: Formation,
  plan: DepthPlan,
  byId: Map<string, Player>,
  baseSeason: number,
  season: number,
  style: SeasonStyle,
  tiers: number,
): Fit[] {
  const fits: Fit[] = [];
  for (const slot of readingOrder(formation)) {
    if (familiarityFor(target, slot.position) < FIT_FAMILIARITY) continue;
    const here = (plan.slots[slot.id] ?? [])
      .map((id) => byId.get(id))
      .filter(
        (p): p is Player =>
          !!p &&
          p.id !== target.id &&
          contractState(p, season, style, baseSeason) !== 'left' &&
          !isLoanedOut(p, baseSeason, season),
      );
    const ahead = here.filter((p) => p.ability >= target.ability);
    const behind = here.filter((p) => p.ability < target.ability);
    const order = [...ahead, target, ...behind];
    const entries = order.map((player, tier): FitEntry => {
      if (player === target) return { player, him: true, tier, shift: 'none' };
      const was = here.indexOf(player);
      const shift: Shift = tier >= tiers ? 'out' : tier > was ? 'down' : 'none';
      return { player, him: false, tier, shift };
    });
    fits.push({ slot, tier: ahead.length, entries });
  }
  return fits;
}

/** His best fit: the highest tier, and the first position in reading order on a tie. */
export function bestFit(fits: Fit[]): Fit | undefined {
  return fits.reduce<Fit | undefined>(
    (best, f) => (!best || f.tier < best.tier ? f : best),
    undefined,
  );
}

/**
 * Positions he plays that this formation has no use for, or that he plays
 * below Accomplished, so they aren't counted.
 */
export function otherPositions(target: Player, formation: Formation): PositionCode[] {
  const used = new Set(formation.slots.map((s) => s.position));
  return (Object.keys(target.positions) as PositionCode[]).filter(
    (code) => !used.has(code) || familiarityFor(target, code) < FIT_FAMILIARITY,
  );
}

/** "Starter", "2nd choice", "3rd choice". */
export function tierText(tier: number): string {
  if (tier === 0) return 'Starter';
  return `${ordinal(tier + 1)} choice`;
}

export function ordinal(n: number): string {
  const ends = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${ends[(v - 20) % 10] ?? ends[v] ?? ends[0]}`;
}

function readingOrder(formation: Formation): FormationSlot[] {
  return [...formation.slots].sort((a, b) => a.y - b.y || a.x - b.x);
}
