import {
  DepthPlan,
  Formation,
  FormationSlot,
  Player,
  PositionCode,
  PRIORITIES,
  SeasonStyle,
  unratedLast,
} from './models';
import { activeTiers, familiarityFor } from './projection';
import { GAP, playersOf, without } from './tiers';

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
 * the position is full. Players gone by that season don't count. A tier left
 * open above a stronger player stays open unless it's the only room for him;
 * one above a weaker player is used up.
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
    const here = without(
      activeTiers(plan.slots[slot.id] ?? [], byId, baseSeason, season, style),
      (id) => id === target.id,
    );
    const weaker = (id: string) => byId.get(id)!.ability < target.ability;
    const ahead = without(here, weaker);
    const entries: FitEntry[] = [];
    const add = (id: string, tier: number) => {
      const shift: Shift = tier >= tiers ? 'out' : tier > here.indexOf(id) ? 'down' : 'none';
      entries.push({ player: byId.get(id)!, him: false, tier, shift });
    };
    ahead.forEach((id, tier) => {
      if (id !== GAP) add(id, tier);
    });
    const lastOpen = ahead.lastIndexOf(GAP);
    const tier = ahead.length >= tiers && lastOpen >= 0 ? lastOpen : ahead.length;
    entries.push({ player: target, him: true, tier, shift: 'none' });
    let next = Math.max(ahead.length, tier + 1);
    for (const id of playersOf(here).filter(weaker)) {
      next = Math.max(next, here.indexOf(id));
      add(id, next++);
    }
    entries.sort((a, b) => a.tier - b.tier);
    fits.push({ slot, tier, entries });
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

/** FM's order down the pitch, used to place a player by their best position. */
const POSITION_ORDER: PositionCode[] = [
  'GK',
  'DR',
  'DC',
  'DL',
  'WBR',
  'WBL',
  'DM',
  'MR',
  'MC',
  'ML',
  'AMR',
  'AMC',
  'AML',
  'ST',
];

/** The position a player knows best, the first down the pitch on a tie. */
export function bestPosition(p: Player): PositionCode {
  const entries = Object.entries(p.positions) as [PositionCode, number][];
  entries.sort(
    (a, b) => b[1] - a[1] || POSITION_ORDER.indexOf(a[0]) - POSITION_ORDER.indexOf(b[0]),
  );
  return entries[0]?.[0] ?? 'ST';
}

export type PositionGroup = 'gk' | 'def' | 'mid' | 'fwd';

/** The same groups as the squad screen. */
export const POSITION_GROUPS: { id: PositionGroup; label: string }[] = [
  { id: 'gk', label: 'GK' },
  { id: 'def', label: 'Defenders' },
  { id: 'mid', label: 'Midfielders' },
  { id: 'fwd', label: 'Forwards' },
];

const GROUP_OF: Record<PositionCode, PositionGroup> = {
  GK: 'gk',
  DR: 'def',
  DC: 'def',
  DL: 'def',
  WBR: 'def',
  WBL: 'def',
  DM: 'mid',
  MR: 'mid',
  MC: 'mid',
  ML: 'mid',
  AMC: 'mid',
  AMR: 'fwd',
  AML: 'fwd',
  ST: 'fwd',
};

export interface TargetFilter {
  group: PositionGroup | 'all';
  maxAge: number | null;
  minAbility: number | null;
  minPotential: number | null;
}

export const NO_FILTER: TargetFilter = {
  group: 'all',
  maxAge: null,
  minAbility: null,
  minPotential: null,
};

export function isFiltering(f: TargetFilter): boolean {
  return f.group !== 'all' || f.maxAge !== null || f.minAbility !== null || f.minPotential !== null;
}

/**
 * Whether a target passes every filter. `age` is their age in the season shown;
 * a potential range counts by its top.
 */
export function matchesFilter(p: Player, age: number, f: TargetFilter): boolean {
  return (
    (f.group === 'all' || playsIn(p, f.group)) &&
    (f.maxAge === null || age <= f.maxAge) &&
    (f.minAbility === null || p.ability >= f.minAbility) &&
    (f.minPotential === null || (p.potentialMax ?? p.potential) >= f.minPotential)
  );
}

/** In a group by best position, or by any played at Accomplished or better. */
function playsIn(p: Player, group: PositionGroup): boolean {
  if (GROUP_OF[bestPosition(p)] === group) return true;
  return (Object.keys(p.positions) as PositionCode[]).some(
    (code) => GROUP_OF[code] === group && familiarityFor(p, code) >= FIT_FAMILIARITY,
  );
}

export type TargetSortKey = 'name' | 'position' | 'age' | 'ability' | 'potential' | 'priority';

export interface TargetSort {
  key: TargetSortKey;
  dir: 1 | -1;
}

/** Names and positions start at the top of their order; the rest start with the highest. */
export function firstDirection(key: TargetSortKey): 1 | -1 {
  return key === 'name' || key === 'position' ? 1 : -1;
}

/** Orders two targets; 0 on a tie. Targets without a priority or a rating go last in both directions. */
export function compareTargets(a: Player, b: Player, { key, dir }: TargetSort): number {
  switch (key) {
    case 'name':
      return dir * a.name.localeCompare(b.name);
    case 'position':
      return (
        dir * (POSITION_ORDER.indexOf(bestPosition(a)) - POSITION_ORDER.indexOf(bestPosition(b)))
      );
    case 'age':
      return dir * (a.age - b.age);
    case 'ability':
      return unratedLast(a, b, key) || dir * (a.ability - b.ability);
    case 'potential':
      return (
        unratedLast(a, b, key) ||
        dir *
          (a.potential - b.potential ||
            (a.potentialMax ?? a.potential) - (b.potentialMax ?? b.potential))
      );
    case 'priority':
      if (!a.priority || !b.priority) return Number(!a.priority) - Number(!b.priority);
      return dir * (PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority));
  }
}
