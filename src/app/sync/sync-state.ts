import { isObject } from '../domain/lineups';
import { BackupEntry } from '../state/backup';
import { getItem, setItem } from '../state/browser-storage';
import { DEFAULT_TIERS } from '../state/plan-store';
import { SYNC_KEY } from './sync-status';

/** What this browser and the account last agreed on for one save. */
export interface Agreed {
  /** The account's version, 0 while an upload has never been confirmed. */
  version: number;
  /** Fingerprint of the save as it was then: a different one now means it was changed here. */
  print: string;
  /** Fingerprint of an upload that got no answer, to recognise it if it arrived after all. */
  sending?: string;
}

/** A save to delete in the account, if that still has what was deleted here. */
export interface Deletion {
  version: number;
  name: string;
  /** As in `Agreed`. */
  sending?: string;
}

export interface SyncState {
  /** Signed in as far as this browser knows. */
  on: boolean;
  /** The account everything below is about. An address can move to another account, an id can't. */
  account: string;
  email: string;
  saves: Record<string, Agreed>;
  /** Removed from this device only, by id, with the name they had. */
  away: Record<string, string>;
  /** Deleted everywhere, but the account hasn't been told yet. */
  deleting: Record<string, Deletion>;
  /** When the account was last up to date with this browser, in ms. */
  syncedAt: number | null;
}

export const NO_SYNC: SyncState = {
  on: false,
  account: '',
  email: '',
  saves: {},
  away: {},
  deleting: {},
  syncedAt: null,
};

export function readSyncState(): SyncState {
  try {
    const stored: unknown = JSON.parse(getItem(SYNC_KEY) ?? 'null');
    if (!isObject(stored)) return NO_SYNC;
    const part = (key: string) => (isObject(stored[key]) ? stored[key] : {});
    return {
      on: stored['on'] === true,
      account: typeof stored['account'] === 'string' ? stored['account'] : '',
      email: typeof stored['email'] === 'string' ? stored['email'] : '',
      saves: part('saves') as SyncState['saves'],
      away: part('away') as SyncState['away'],
      deleting: part('deleting') as SyncState['deleting'],
      syncedAt: typeof stored['syncedAt'] === 'number' ? stored['syncedAt'] : null,
    };
  } catch {
    return NO_SYNC;
  }
}

export function writeSyncState(state: SyncState): void {
  setItem(SYNC_KEY, JSON.stringify(state));
}

/** A copy of a record without one key. */
export function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
}

/**
 * Tells whether a save changed. Leaves out which formation and lineup are on
 * screen: each device has its own, and only looking at a save is no change.
 */
export function fingerprint({ save, plans }: BackupEntry): string {
  const lineups = Object.entries(plans?.lineups ?? {}).map(([id, { list }]) => [id, list] as const);
  return hash(
    canonical({
      // A save from before saves had names reads the same as once it has been stored again.
      save: { ...save, name: save.name || save.club, dataNote: save.dataNote ?? '' },
      tiers: plans?.tiers ?? DEFAULT_TIERS,
      plans: plans?.plans ?? {},
      lineups: Object.fromEntries(lineups),
    }),
  );
}

/** JSON with its keys in order, so the same data always reads the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((v) => canonical(v ?? null)).join()}]`;
  if (!isObject(value)) return JSON.stringify(value) ?? 'null';
  const parts = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`);
  return `{${parts.join()}}`;
}

/** A 53-bit hash (cyrb53): plenty to notice a change, and no secret depends on it. */
function hash(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}.${text.length.toString(36)}`;
}

/** What to call this device in the name of a copy: "Man Utd (from iPhone)". */
export function deviceName(agent = navigator.userAgent, touch = navigator.maxTouchPoints): string {
  if (/iPhone/.test(agent)) return 'iPhone';
  // An iPad says it's a Mac, but no Mac has a touch screen.
  if (/iPad/.test(agent) || (/Macintosh/.test(agent) && touch > 1)) return 'iPad';
  if (/Android/.test(agent)) return 'Android';
  if (/Macintosh/.test(agent)) return 'Mac';
  if (/Windows/.test(agent)) return 'Windows';
  if (/CrOS/.test(agent)) return 'Chromebook';
  if (/Linux/.test(agent)) return 'Linux';
  return 'another device';
}
