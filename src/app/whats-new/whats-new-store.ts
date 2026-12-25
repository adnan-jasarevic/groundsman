import { DOCUMENT } from '@angular/common';
import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { version } from '../../../package.json';
import { getItem, setItem } from '../state/browser-storage';
import { SaveLibrary } from '../state/save-library';
import { TutorialStore } from '../tutorial/tutorial-store';
import { compareVersions, isVersion } from './version';

/** The newest version whose changes this browser has been shown. */
export const SEEN_VERSION_KEY = 'groundsman.seenVersion';

/** The version that is running. Specs provide their own. */
export const APP_VERSION = new InjectionToken<string>('APP_VERSION', {
  providedIn: 'root',
  factory: () => version,
});

/**
 * Decides, once each time the app is opened, whether to show what changed since the last visit.
 * The window itself loads only when it is due.
 */
@Injectable({ providedIn: 'root' })
export class WhatsNewStore {
  private readonly doc = inject(DOCUMENT);
  private readonly library = inject(SaveLibrary);
  private readonly version = inject(APP_VERSION);
  private readonly tutorial = inject(TutorialStore);

  /** The last version seen here. Null for someone who has saves from before this was kept. */
  readonly since = signal<string | null>(null);
  /** There are changes to show. True from the start, before the window has loaded. */
  readonly due = signal(false);
  /** The window is on screen. */
  readonly open = signal(false);

  /** Someone began using the app before the window had loaded. */
  private busy = false;

  /** Called once, as the app starts. */
  start(): void {
    // Without storage, closing the window couldn't be remembered and it would be back every time.
    if (this.library.problem()) return;
    const stored = getItem(SEEN_VERSION_KEY);
    const seen = isVersion(stored) ? stored : null;
    if (seen ? compareVersions(this.version, seen) <= 0 : !this.library.saves().length) {
      // Someone new has nothing to catch up on. A newer version seen here before stays noted.
      if (!seen) setItem(SEEN_VERSION_KEY, this.version);
      return;
    }
    // One window at a time. The version stays unseen, so this waits until the app is next opened.
    if (this.tutorial.offering()) return;
    this.since.set(seen);
    this.due.set(true);
    const begun = () => (this.busy = true);
    for (const type of ['pointerdown', 'keydown'])
      this.doc.addEventListener(type, begun, { once: true, capture: true, passive: true });
  }

  /** The window has loaded. If it would interrupt by now, it waits until the app is next opened. */
  show(): void {
    if (!this.due()) return;
    if (this.busy || this.tutorial.needed() || this.doc.querySelector('dialog[open]'))
      this.due.set(false);
    else this.open.set(true);
  }

  /** The window was closed, by whichever route. */
  close(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.due.set(false);
    setItem(SEEN_VERSION_KEY, this.version);
  }
}
