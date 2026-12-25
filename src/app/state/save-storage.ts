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
  return getItem(LIBRARY_KEY) === null && getItem(LEGACY_SAVE_KEY) === null;
}

/** The list of saves, moving a squad stored before several saves existed into it. */
export function readLibrary(): Library {
  const stored = read<Library>(LIBRARY_KEY);
  if (stored) {
    const ids = stored.ids.filter((id) => readSave(id) !== null);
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
  return read<SaveFile>(saveKey(id));
}

export function writeSave(save: SaveFile): boolean {
  return write(saveKey(save.id), save);
}

export function readPlans(id: string): StoredPlans | null {
  return read<StoredPlans>(plansKey(id));
}

export function writePlans(id: string, plans: StoredPlans): boolean {
  return write(plansKey(id), plans);
}

export function removeSave(id: string): void {
  removeItem(saveKey(id));
  removeItem(plansKey(id));
}

/** Rough size of Groundsman's data in this browser, in bytes (UTF-16, two per character). */
export function storageBytes(): number {
  try {
    let chars = 0;
    for (const [key, value] of allItems()) {
      if (key.startsWith('groundsman.')) chars += key.length + value.length;
    }
    return chars * 2;
  } catch {
    return 0;
  }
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
