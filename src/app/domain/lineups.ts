import { DepthPlan } from './models';

/**
 * Several lineups per formation. Plans are kept by lineup id. A formation's
 * first lineup goes by the formation's own id, as its only plan always has, so
 * a save without extra lineups looks the same as it did before they existed.
 */
export interface Lineup {
  id: string;
  name: string;
}

/** A formation's lineups in the order they were added, and the one that's open. */
export interface LineupSet {
  open: string;
  list: Lineup[];
}

export const FIRST_LINEUP = 'First choice';
export const MAX_LINEUP_NAME = 30;
const EXTRA = 'lineup-';

export function newLineupId(): string {
  return `${EXTRA}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** True for a lineup added next to a formation's first one. */
export function isExtraLineup(id: string): boolean {
  return id.startsWith(EXTRA);
}

/** What a formation has until the user adds or renames a lineup. */
export function firstLineup(formationId: string): LineupSet {
  return { open: formationId, list: [{ id: formationId, name: FIRST_LINEUP }] };
}

/** Whether a formation is back to that, so there is nothing to store about it. */
export function isPlainSet(formationId: string, { list }: LineupSet): boolean {
  return list.length === 1 && list[0].id === formationId && list[0].name === FIRST_LINEUP;
}

/** Reads lineup sets from storage or a backup, leaving out what can't be one. */
export function readSets(value: unknown): Record<string, LineupSet> {
  const sets: Record<string, LineupSet> = {};
  if (!isObject(value)) return sets;
  for (const [formationId, set] of Object.entries(value)) {
    if (!isSafeId(formationId) || !isObject(set) || !Array.isArray(set['list'])) continue;
    const seen = new Set<string>();
    const list = (set['list'] as unknown[]).flatMap((entry) => {
      if (!isObject(entry)) return [];
      const { id, name } = entry;
      if (typeof id !== 'string' || typeof name !== 'string' || !name.trim()) return [];
      if ((id !== formationId && !isExtraLineup(id)) || seen.has(id)) return [];
      seen.add(id);
      return [{ id, name }];
    });
    if (!list.length) continue;
    const open = list.find((l) => l.id === set['open']) ?? list[0];
    sets[formationId] = { open: open.id, list };
  }
  return sets;
}

/** The plans of the lineups in these sets that can be read. */
export function readExtraPlans(
  value: unknown,
  sets: Record<string, LineupSet>,
): Record<string, DepthPlan> {
  const plans: Record<string, DepthPlan> = {};
  if (!isObject(value)) return plans;
  for (const { list } of Object.values(sets)) {
    for (const { id } of list) {
      const plan = isExtraLineup(id) ? readPlan(value[id]) : null;
      if (plan) plans[id] = plan;
    }
  }
  return plans;
}

/** Far more than any position holds, so only a tampered plan is cut. */
const MOST_IN_SLOT = 50;

/** A plan as the planner can use it, or null when it can't be read. */
export function readPlan(value: unknown): DepthPlan | null {
  if (!isObject(value) || !isObject(value['slots'])) return null;
  const slots = Object.entries(value['slots']).filter(([id]) => isSafeId(id));
  if (!slots.every(([, ids]) => Array.isArray(ids) && ids.every((id) => typeof id === 'string')))
    return null;
  return {
    ...(value as unknown as DepthPlan),
    slots: Object.fromEntries(
      (slots as [string, string[]][]).map(([id, ids]) => [id, ids.slice(0, MOST_IN_SLOT)]),
    ),
  };
}

/** False for names every object already has, such as "constructor": looking those up finds the wrong thing. */
export function isSafeId(id: string): boolean {
  return !(id in {});
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
