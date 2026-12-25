import { signal, untracked } from '@angular/core';

/**
 * The one way in and out of localStorage. While the tutorial runs, a scratch pad
 * lies over it: everything the app reads and writes stays on the pad, and the
 * user's own data is out of reach until the pad is thrown away.
 */
const pad = signal<Map<string, string> | null>(null);

interface Refused {
  value: string;
  /** What the browser had when it refused. If that changes, another tab stored something newer. */
  over: string | null;
}

/** What the browser refused to store (blocked or full), kept until it takes it or the tab closes. */
const refused = new Map<string, Refused>();

/** Reading inside a computed or linked signal reads again when the pad comes or goes. */
export function getItem(key: string): string | null {
  const scratch = pad();
  if (scratch) return scratch.get(key) ?? null;
  const value = kept(key);
  if (value !== undefined) return value;
  // From here on this tab works with the newer one, so there is nothing left to store.
  refused.delete(key);
  return stored(key);
}

/** Returns false when the browser won't store it. */
export function setItem(key: string, value: string): boolean {
  const scratch = untracked(pad);
  if (scratch) {
    scratch.set(key, value);
    return true;
  }
  try {
    localStorage.setItem(key, value);
  } catch {
    refused.set(key, { value, over: stored(key) });
    return false;
  }
  refused.delete(key);
  storeRefused();
  return true;
}

export function removeItem(key: string): void {
  const scratch = untracked(pad);
  if (scratch) {
    scratch.delete(key);
    return;
  }
  refused.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to remove: storage is blocked.
  }
  storeRefused();
}

/** False while something this tab wrote isn't in the browser. */
export function allStored(): boolean {
  return refused.size === 0;
}

/** Every key with its value, also those the browser refused. */
export function allItems(): [string, string][] {
  const scratch = untracked(pad);
  if (scratch) return [...scratch];
  const items = new Map<string, string>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      items.set(key, localStorage.getItem(key) ?? '');
    }
  } catch {
    // Blocked: there is only what was refused.
  }
  for (const key of refused.keys()) {
    const value = kept(key);
    if (value !== undefined) items.set(key, value);
  }
  return [...items];
}

/** False when the browser blocks storage outright (some private modes, blocked site data). */
export function storageAvailable(): boolean {
  if (untracked(pad)) return true;
  try {
    const probe = 'groundsman.probe';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return true;
  } catch (e) {
    return isFull(e);
  }
}

/** Lays a scratch pad over the user's data, with this on it. */
export function openPad(contents: Record<string, string>): void {
  pad.set(new Map(Object.entries(contents)));
}

/** Throws the pad away. The user's data is as it was, or as another tab left it. */
export function closePad(): void {
  pad.set(null);
}

/** Writes on the pad and lets the screens that remember it read again. */
export function rewritePad(key: string, value: string): void {
  const scratch = untracked(pad);
  if (scratch) pad.set(new Map(scratch).set(key, value));
}

export function padOpen(): boolean {
  return untracked(pad) !== null;
}

/** For specs, which share one browser. */
export function forgetRefused(): void {
  refused.clear();
}

/** What was refused for a key, unless the browser has something newer by now. */
function kept(key: string): string | undefined {
  const entry = refused.get(key);
  return entry && stored(key) === entry.over ? entry.value : undefined;
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Tries again, now that there may be room. Never over something newer. */
function storeRefused(): void {
  for (const key of refused.keys()) {
    const value = kept(key);
    if (value === undefined) continue;
    try {
      localStorage.setItem(key, value);
      refused.delete(key);
    } catch {
      // Still no room for this one.
    }
  }
}

/** Some browsers call blocked storage full too, but then there is nothing in it. */
function isFull(error: unknown): boolean {
  if (!(error instanceof DOMException)) return false;
  if (!['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'].includes(error.name)) return false;
  try {
    return localStorage.length > 0;
  } catch {
    return false;
  }
}
