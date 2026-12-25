import { computed, inject, Injectable, signal } from '@angular/core';
import { PlanStore } from '../state/plan-store';
import { neverUsed } from '../state/save-storage';

/** A step of a part, by their ids. */
export interface TutorialPlace {
  part: string;
  step: string;
}

/** What is remembered about the tutorial in this browser. */
export interface TutorialProgress {
  /** A first-time visitor has said yes or no. */
  answered?: boolean;
  /** Being played. Still there on opening the app when it was closed or reloaded halfway. */
  open?: boolean;
  /** Where to carry on from. */
  at?: TutorialPlace;
  /** The parts played to the end. */
  done?: string[];
}

/** The part to play, where in it to start, and what to focus once it's closed. */
export interface TutorialRequest {
  part: string;
  step?: string;
  returnTo?: string;
}

export const TUTORIAL_KEY = 'groundsman.tutorial';

/** Small enough for the main bundle: the tutorial itself loads the first time it's needed. */
@Injectable({ providedIn: 'root' })
export class TutorialStore {
  private readonly stored = signal<TutorialProgress>(readProgress());
  readonly progress = this.stored.asReadonly();

  /**
   * Whether to offer the tutorial, decided once as the app opens: to someone
   * who has never had a save here and hasn't said no, or who was cut off
   * halfway. Never to anyone with a save.
   */
  readonly offering = signal(
    !inject(PlanStore).hasSave() &&
      neverUsed() &&
      (!this.stored().answered || !!this.stored().open),
  );
  readonly playing = signal<TutorialRequest | null>(null);
  /** Goes up to have the open screen drawn from scratch, without what was typed or opened on it. */
  readonly redraws = signal(0);
  readonly needed = computed(() => this.offering() || this.playing() !== null);

  play(request: TutorialRequest): void {
    this.offering.set(false);
    this.playing.set(request);
  }

  redraw(): void {
    this.redraws.update((n) => n + 1);
  }

  decline(): void {
    if (!this.offering()) return;
    this.offering.set(false);
    this.remember({ answered: true, open: false });
  }

  /** Kept straight in the browser, past the scratch pad the tutorial plays on. */
  remember(change: TutorialProgress): void {
    this.stored.update((progress) => ({ ...progress, ...change }));
    try {
      localStorage.setItem(TUTORIAL_KEY, JSON.stringify(this.stored()));
    } catch {
      // Not stored: it's offered again next time.
    }
  }
}

function readProgress(): TutorialProgress {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(TUTORIAL_KEY) ?? '{}');
    return typeof stored === 'object' && stored ? stored : {};
  } catch {
    return {};
  }
}
