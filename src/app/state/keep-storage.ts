import { getItem, padOpen, setItem } from './browser-storage';

const ASKED_KEY = 'groundsman.askedToKeep';
const ASK_AGAIN = 30 * 86_400_000;
let asked = false;

/**
 * Asks the browser not to clear the saves by itself when it runs short of space.
 * Some browsers put that to the user and some decide on their own, so a refusal
 * is left alone for a month. It is no backup: the user can still clear it all.
 */
export async function askToKeep(now = Date.now()): Promise<void> {
  if (asked || padOpen()) return;
  asked = true;
  const storage = navigator.storage as StorageManager | undefined;
  if (!storage?.persist) return;
  try {
    if (await storage.persisted()) return;
    if (padOpen() || now - Number(getItem(ASKED_KEY) ?? 0) < ASK_AGAIN) return;
    setItem(ASKED_KEY, String(now));
    await storage.persist();
  } catch {
    // Not allowed here: the saves are as safe as they were.
  }
}

/** For specs, which share one page. */
export function forgetAsked(): void {
  asked = false;
}
