import {
  firstLineup,
  isExtraLineup,
  isObject,
  isSafeId,
  LineupSet,
  readExtraPlans,
  readPlan,
  readSets,
} from '../domain/lineups';
import { DepthPlan, SaveFile } from '../domain/models';
import { MAX_TIERS, MIN_TIERS } from '../domain/tiers';
import { allItems, getItem, removeItem, setItem } from './browser-storage';

/** Local-only storage: every save and its plans live in this browser's localStorage. */

export interface StoredPlans {
  formationId: string;
  tiers: number;
  /** By lineup id, which for a formation's first lineup is the formation's own id. */
  plans: Record<string, DepthPlan>;
  /** By formation id. Absent for a formation with just its first lineup. */
  lineups?: Record<string, LineupSet>;
}

/**
 * The lineups added next to the first ones. They have a key of their own
 * because a tab still running a version without them rewrites the plans key
 * with only what it knows, and never touches this one.
 */
interface StoredLineups {
  sets: Record<string, LineupSet>;
  plans: Record<string, DepthPlan>;
}

export interface Library {
  activeId: string | null;
  /** Saves in the order they were added. */
  ids: string[];
  /** ISO date of the last full backup. */
  lastBackup: string | null;
}

const LIBRARY_KEY = 'groundsman.library';
/** Before several saves, the one squad lived here. */
const LEGACY_SAVE_KEY = 'groundsman.save';
const saveKey = (id: string) => `groundsman.save.${id}`;
const plansKey = (id: string) => `groundsman.plans.${id}`;
const lineupsKey = (id: string) => `groundsman.lineups.${id}`;

const EMPTY: Library = { activeId: null, ids: [], lastBackup: null };

function read<T>(key: string): T | null {
  const raw = getItem(key);
  try {
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  return setItem(key, JSON.stringify(value));
}

/** The ids of every save stored here, for when the list of them can't be read. */
function storedIds(): string[] {
  const prefix = saveKey('');
  return allItems()
    .filter(([key]) => key.startsWith(prefix))
    .map(([key]) => key.slice(prefix.length));
}

/** The list of saves as a value to store, with one save open. */
export function onlySave(save: SaveFile, plans: StoredPlans): Record<string, string> {
  const library: Library = { activeId: save.id, ids: [save.id], lastBackup: null };
  return {
    [LIBRARY_KEY]: JSON.stringify(library),
    [saveKey(save.id)]: JSON.stringify(save),
    [plansKey(save.id)]: JSON.stringify(plans),
  };
}

/** True when no save has ever been kept in this browser. */
export function neverUsed(): boolean {
  return getItem(LIBRARY_KEY) === null && getItem(LEGACY_SAVE_KEY) === null && !storedIds().length;
}

/** Whether a key holds a save, its plans or the list of saves. */
export function isSaveData(key: string): boolean {
  return key === LIBRARY_KEY || [saveKey(''), plansKey(''), lineupsKey('')].some((k) => key.startsWith(k));
}

/** The list of saves just as it's stored. Null before the first save, and once the site data has been cleared. */
export function storedLibrary(): Library | null {
  const stored = read<Library>(LIBRARY_KEY);
  return Array.isArray(stored?.ids) ? stored : null;
}

/** The list of saves, moving a squad stored before several saves existed into it. */
export function readLibrary(): Library {
  // Site data cleared in an open tab takes the list along, but not what that tab stores afterwards.
  if (getItem(LIBRARY_KEY) !== null || storedIds().length) {
    const stored: Partial<Library> = read<Library>(LIBRARY_KEY) ?? {};
    const listed = Array.isArray(stored.ids) ? stored.ids : storedIds();
    const ids = listed.filter((id) => readSave(id) !== null);
    const activeId =
      stored.activeId && ids.includes(stored.activeId) ? stored.activeId : (ids[0] ?? null);
    return { ids, activeId, lastBackup: stored.lastBackup ?? null };
  }
  const legacy = read<SaveFile>(LEGACY_SAVE_KEY);
  if (!legacy) return EMPTY;
  const save = { ...legacy, name: legacy.name || legacy.club };
  const library: Library = { activeId: save.id, ids: [save.id], lastBackup: null };
  // Plans already sit under the save's id, so only the squad and the list move.
  if (writeSave(save) && writeLibrary(library)) {
    removeItem(LEGACY_SAVE_KEY);
  }
  return library;
}

export function writeLibrary(library: Library): boolean {
  return write(LIBRARY_KEY, library);
}

export function readSave(id: string): SaveFile | null {
  const save = read<SaveFile>(saveKey(id));
  // Anything without a squad can't be opened, and would stop the app from starting.
  return Array.isArray(save?.players) && Array.isArray(save.shortlist) ? save : null;
}

export function writeSave(save: SaveFile): boolean {
  return write(saveKey(save.id), save);
}

export function readPlans(id: string): StoredPlans | null {
  const stored = tidyPlans(read<unknown>(plansKey(id)));
  if (!stored) return null;
  const { sets, plans } = readLineups(id);
  if (!Object.keys(sets).length) return stored;
  return { ...stored, plans: { ...stored.plans, ...plans }, lineups: sets };
}

/**
 * Stores a save's plans. `known` holds the lineups this tab has had open; any
 * others in storage were added in another tab since, and are kept.
 */
export function writePlans(id: string, plans: StoredPlans, known?: ReadonlySet<string>): boolean {
  const { lineups = {}, ...rest } = plans;
  const all = Object.entries(plans.plans);
  const first = Object.fromEntries(all.filter(([key]) => !isExtraLineup(key)));
  const own = { sets: lineups, plans: Object.fromEntries(all.filter(([k]) => isExtraLineup(k))) };
  const extra =
    known && getItem(plansKey(id)) !== null ? withUnknown(own, readLineups(id), known) : own;
  let ok = true;
  if (Object.keys(extra.sets).length) ok = write(lineupsKey(id), extra);
  else removeItem(lineupsKey(id));
  return write(plansKey(id), { ...rest, plans: first }) && ok;
}

function readLineups(id: string): StoredLineups {
  const stored = read<Partial<StoredLineups>>(lineupsKey(id));
  const sets = readSets(stored?.sets);
  return { sets, plans: readExtraPlans(stored?.plans, sets) };
}

function withUnknown(
  own: StoredLineups,
  stored: StoredLineups,
  known: ReadonlySet<string>,
): StoredLineups {
  const sets = { ...own.sets };
  const plans = { ...own.plans };
  for (const [formationId, set] of Object.entries(stored.sets)) {
    const added = set.list.filter((l) => isExtraLineup(l.id) && !known.has(l.id));
    if (!added.length) continue;
    const first = set.list.filter((l) => l.id === formationId);
    const mine = sets[formationId] ?? {
      ...firstLineup(formationId),
      ...(first[0] && { list: first }),
    };
    sets[formationId] = { ...mine, list: [...mine.list, ...added] };
    for (const { id } of added) if (stored.plans[id]) plans[id] = stored.plans[id];
  }
  return { sets, plans };
}

/**
 * Stored or restored plans in the shape the planner relies on, or null when
 * there is nothing to go by. A plan that can't be read is left out alone, and
 * the depth is kept within reach: the app draws every tier it's told to.
 */
export function tidyPlans(value: unknown): StoredPlans | null {
  if (!isObject(value) || !isObject(value['plans'])) return null;
  const { formationId, tiers } = value;
  if (typeof formationId !== 'string' || typeof tiers !== 'number') return null;
  const plans = Object.entries(value['plans']).flatMap(([id, stored]) => {
    const plan = isSafeId(id) ? readPlan(stored) : null;
    return plan ? [[id, plan] as const] : [];
  });
  return {
    ...(value as unknown as StoredPlans),
    tiers: Math.min(MAX_TIERS, Math.max(MIN_TIERS, Math.round(tiers))),
    plans: Object.fromEntries(plans),
  };
}

export function removeSave(id: string): void {
  removeItem(saveKey(id));
  removeItem(plansKey(id));
  removeItem(lineupsKey(id));
}

/** Rough size of Groundsman's data in this browser, in bytes (UTF-16, two per character). */
export function storageBytes(): number {
  let chars = 0;
  for (const [key, value] of allItems()) {
    if (key.startsWith('groundsman.')) chars += key.length + value.length;
  }
  return chars * 2;
}

export function newSaveId(): string {
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** The club's name, or "Club 2", "Club 3"… when a save already uses it. */
export function suggestName(club: string, taken: string[]): string {
  const base = club.trim();
  const used = new Set(taken.map((n) => n.trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) if (!used.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}
