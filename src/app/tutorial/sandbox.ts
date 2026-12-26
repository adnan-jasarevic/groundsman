import { ApplicationRef, inject, Injectable, OnDestroy } from '@angular/core';
import { TIPS_KEY } from '../depth-chart/depth-chart';
import { BackupEntry } from '../state/backup';
import { allStored, closePad, getItem, openPad } from '../state/browser-storage';
import { PlanStore } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { onlySave } from '../state/save-storage';
import { STORED_LOOK, ThemeStore } from '../state/theme';
import { SAMPLE_PLANS, SAMPLE_SAVE } from './sample-squad';

/** Where the user was, to put back afterwards. Their squad itself stays in the browser. */
interface Before {
  id: string | null;
  /** The open save when the browser doesn't have it as it is: the development squad, or with storage full. */
  unlisted: BackupEntry | null;
  /** It has changes the browser wouldn't store. */
  unstored: boolean;
  season: number;
  selected: string | null;
  trying: ReturnType<ThemeStore['trying']>;
}

/**
 * Swaps the user's squad for the sample one and back. The sample lives on a
 * scratch pad in memory, so there is nothing to clean up: closing the tab,
 * reloading or a crash also leaves the browser as it was.
 */
@Injectable()
export class Sandbox implements OnDestroy {
  private readonly app = inject(ApplicationRef);
  private readonly store = inject(PlanStore);
  private readonly library = inject(SaveLibrary);
  private readonly themes = inject(ThemeStore);
  private before: Before | null = null;
  /** The user's theme, which the tutorial is shown in too. */
  private readonly look: Record<string, string> = {};

  /** Shows the sample squad as it is at the start, also when it's open already. */
  open(): void {
    if (!this.before) {
      // Stores a change made a moment ago, before the pad is in the way.
      this.app.tick();
      const save = this.store.hasSave() ? this.store.save() : null;
      this.before = {
        id: save?.id ?? null,
        unlisted:
          save && (!allStored() || this.library.activeId() !== save.id) ? this.store.entry() : null,
        unstored: !allStored(),
        season: this.store.season(),
        selected: this.store.selectedId(),
        trying: this.themes.trying(),
      };
      for (const key of STORED_LOOK) {
        const value = getItem(key);
        if (value !== null) this.look[key] = value;
      }
    }
    this.themes.goBack();
    openPad({ ...this.look, [TIPS_KEY]: 'read', ...onlySave(SAMPLE_SAVE, SAMPLE_PLANS) });
    this.store.reopen(SAMPLE_SAVE.id);
  }

  /** Back to the user's own save, or to none. */
  close(): void {
    const before = this.before;
    if (!before) return;
    this.before = null;
    for (const key of STORED_LOOK) delete this.look[key];
    closePad();
    this.store.reopen(before.id, before.unlisted);
    if (before.unstored) this.store.storeAgain();
    if (before.id && this.store.save().id === before.id) {
      if (this.store.seasons().includes(before.season)) this.store.setSeason(before.season);
      if (this.store.byId().has(before.selected ?? '')) this.store.selectedId.set(before.selected);
    }
    this.themes.trying.set(before.trying);
    this.app.tick();
  }

  ngOnDestroy(): void {
    if (this.before) closePad();
  }
}
