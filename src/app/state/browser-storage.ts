import { signal, untracked } from '@angular/core';

/**
 * The one way in and out of localStorage. While the tutorial runs, a scratch pad
 * lies over it: everything the app reads and writes stays on the pad, and the
 * user's own data is out of reach until the pad is thrown away.
 */
const pad = signal<Map<string, string> | null>(null);

/** What the browser refused to store (blocked or full), kept until the tab closes. */
const refused = new Map<string, string>();

/** Reading inside a computed or linked signal reads again when the pad comes or goes. */
export function getItem(key: string): string | null {
  const scratch = pad();
  if (scratch) return scratch.get(key) ?? null;
  const kept = refused.get(key);
  if (kept !== undefined) return kept;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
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
    refused.delete(key);
    return true;
  } catch {
    refused.set(key, value);
    return false;
  }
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
}

/** Every key with its value. Throws when the browser blocks storage. */
export function allItems(): [string, string][] {
  const scratch = untracked(pad);
  if (scratch) return [...scratch];
  return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).map((key) => [
    key,
    localStorage.getItem(key) ?? '',
  ]);
}

/** False when the browser blocks storage outright (some private modes, blocked site data). */
export function storageAvailable(): boolean {
  if (untracked(pad)) return true;
  try {
    const probe = 'groundsman.probe';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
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
