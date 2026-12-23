import { inject } from '@angular/core';
import { NavigationError } from '@angular/router';
import { SaveLibrary } from './state/save-library';

/**
 * After an update, a tab that was already open asks for screens under file names that no longer
 * exist, and the server answers with index.html. Loading the address in full picks up the new version.
 */

const RELOADED_AT_KEY = 'groundsman.reloadedAt';
/** A second failure this soon means reloading didn't help, so stop there. */
export const RELOAD_GAP_MS = 60_000;

/** What Chrome, Firefox and Safari say when a lazy-loaded file is missing or isn't JavaScript. */
const CHUNK_ERROR =
  /dynamically imported module|importing a module script failed|not a valid javascript mime type/i;

export function isChunkError(error: unknown): boolean {
  return error instanceof Error && CHUNK_ERROR.test(error.message);
}

/** True if a full load may be tried now, and notes the time so it can't loop. */
export function claimReload(storage: () => Storage, now: number): boolean {
  try {
    const last = Number(storage().getItem(RELOADED_AT_KEY));
    if (last && Math.abs(now - last) < RELOAD_GAP_MS) return false;
    storage().setItem(RELOADED_AT_KEY, String(now));
    return true;
  } catch {
    // Without a note of the last reload there is no guard against a loop.
    return false;
  }
}

/** Router error handler: opens the screen with a full page load when its file couldn't be loaded. */
export function recoverFromMissingChunk(
  error: NavigationError,
  load: (url: string) => void = (url) => location.assign(url),
): void {
  if (!isChunkError(error.error)) return;
  // Offline, a full load would swap a working page for the browser's error page.
  if (!navigator.onLine) return;
  // Changes this browser couldn't store exist only in this tab.
  if (inject(SaveLibrary).problem()) return;
  if (!claimReload(() => sessionStorage, Date.now())) return;
  // The router puts the old address back right after this, so load the new one once it has.
  setTimeout(() => load(error.url));
}
