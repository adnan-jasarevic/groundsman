import { DepthPlan, SaveFile } from '../domain/models';
import { allItems, getItem, removeItem, setItem } from './browser-storage';

/** Local-only storage: every save and its plans live in this browser's localStorage. */

export interface StoredPlans {
  formationId: string;
  tiers: number;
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

/** The list of saves, moving a squad stored before several saves existed into it. */
export function readLibrary(): Library {
  if (getItem(LIBRARY_KEY) !== null) {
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
  const plans = read<unknown>(plansKey(id));
  return isPlans(plans) ? plans : null;
}

export function writePlans(id: string, plans: StoredPlans): boolean {
  return write(plansKey(id), plans);
}

/** Whether stored or restored plans have the shape the planner relies on. */
export function isPlans(value: unknown): value is StoredPlans {
  return (
    isObject(value) &&
    typeof value['formationId'] === 'string' &&
    typeof value['tiers'] === 'number' &&
    isObject(value['plans']) &&
    Object.values(value['plans']).every(
      (plan) =>
        isObject(plan) &&
        isObject(plan['slots']) &&
        Object.values(plan['slots']).every(
          (ids) => Array.isArray(ids) && ids.every((id) => typeof id === 'string'),
        ),
    )
  );
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function removeSave(id: string): void {
  removeItem(saveKey(id));
  removeItem(plansKey(id));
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
