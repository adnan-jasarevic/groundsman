import { Location } from '@angular/common';
import { computed, DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { VIEW_KEY } from '../depth-chart/depth-chart';
import { getItem, rewritePad } from '../state/browser-storage';
import { PlanStore } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { ThemeStore } from '../state/theme';
import { PARTS } from './parts';
import { SAMPLE_SAVE } from './sample-squad';
import { Sandbox } from './sandbox';
import {
  Before,
  Condition,
  TutorialApp,
  TutorialChoice,
  TutorialPart,
  TutorialStep,
  wordsFor,
} from './steps';
import { TutorialRequest, TutorialStore } from './tutorial-store';

/** Marks the tutorial's own navigations, to tell them from the user going somewhere. */
const OWN = 'tutorial';

/**
 * Where people put in or change things of their own. Going there closes the
 * tutorial first, so nothing they enter ends up in the sample squad.
 */
const REAL_SCREENS = ['/import', '/saves', '/settings'];

const MEDIA: Partial<Record<Condition, string>> = {
  narrow: '(max-width: 1100px)',
  phone: '(max-width: 760px)',
  touch: '(hover: none)',
  short: '(max-height: 500px)',
};

/**
 * Plays the parts: which step it's on, getting to its screen, and closing up.
 * One entry goes on the browser's history for a whole visit, so Back leaves the
 * tutorial and lands where it was started.
 */
@Injectable()
export class TutorialRunner {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly doc = inject(DOCUMENT);
  private readonly tutorial = inject(TutorialStore);
  private readonly sandbox = inject(Sandbox);
  private readonly store = inject(PlanStore);
  private readonly library = inject(SaveLibrary);
  private readonly themes = inject(ThemeStore);

  readonly part = signal<TutorialPart | null>(null);
  readonly index = signal(0);
  /** The task on this step has been done. */
  readonly done = signal(false);
  /** The user went to look at another screen. */
  readonly away = signal(false);
  /** Said for a moment after closing. */
  readonly goodbye = signal('');

  readonly step = computed<TutorialStep | null>(() => this.part()?.steps[this.index()] ?? null);
  /** Changes with every step shown, also when it's the same one again. */
  readonly visit = signal(0);

  private readonly media = signal<ReadonlySet<Condition>>(new Set());
  /** Whether the visitor has a save of their own. */
  private readonly returning = signal(false);

  readonly words = computed(() => {
    const step = this.step();
    if (!step) return null;
    const { board } = this.themes.theme();
    const holds = (condition: Condition): boolean => {
      switch (condition) {
        case 'each':
          return this.themes.magnets() === 'each';
        case 'board':
          return board;
        case 'text':
          return !board && this.themes.look().shirts === 'text';
        case 'unsaved':
          return this.library.problem() !== null;
        case 'returning':
          return this.returning();
        default:
          return this.media().has(condition);
      }
    };
    return wordsFor(step, holds, board ? 'magnet' : 'shirt', (id) => this.labels[id] ?? id);
  });

  /** On the last step of a part: where to go from here. */
  readonly choices = computed(() => {
    const part = this.part();
    const step = this.step();
    if (!part || !step || step !== part.steps.at(-1)) return null;
    return (step.choices ?? waysOn(part)).filter(
      (c) => !c.when || (c.when === 'returning') === this.returning(),
    );
  });

  private origin = '';
  private returnTo = '';
  /** Pages the tutorial has added to the history; more once the user goes somewhere too. */
  private pages = 0;
  private leaving = false;
  private was = this.now();
  /** The sample's names for its positions, which stay the same when its formation is changed. */
  private labels: Record<string, string> = {};

  constructor() {
    const win = this.doc.defaultView;
    const queries = Object.entries(MEDIA).flatMap(([name, query]) => {
      const list = win?.matchMedia?.(query);
      return list ? [{ name: name as Condition, list }] : [];
    });
    const update = () =>
      this.media.set(new Set(queries.filter((q) => q.list.matches).map((q) => q.name)));
    update();
    for (const { list } of queries) list.addEventListener('change', update);
    inject(DestroyRef).onDestroy(() => {
      for (const { list } of queries) list.removeEventListener('change', update);
    });

    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (!this.part()) return;
      if (event instanceof NavigationStart) this.onLeave(event);
      if (event instanceof NavigationEnd) this.away.set(!this.onScreen(event.urlAfterRedirects));
    });
  }

  play({ part: id, step, returnTo = '' }: TutorialRequest): void {
    const part = PARTS.find((p) => p.id === id);
    if (!part) return;
    if (!this.part()) {
      this.origin = this.router.url;
      this.pages = 0;
      this.leaving = false;
      this.returnTo = returnTo;
      this.returning.set(this.store.hasSave());
    }
    this.goodbye.set('');
    const starting = !this.part();
    this.sandbox.open();
    this.labels = Object.fromEntries(
      this.store.formation().slots.map((s) => [s.id, this.store.slotLabel(s.id)]),
    );
    this.part.set(part);
    if (starting && this.onScreen(this.router.url)) this.tutorial.redraw();
    this.show(
      Math.max(
        0,
        part.steps.findIndex((s) => s.id === step),
      ),
    );
  }

  next(): void {
    if (this.index() + 1 < this.part()!.steps.length) this.show(this.index() + 1);
  }

  back(): void {
    if (this.index() > 0) this.show(this.index() - 1);
  }

  /** Back to the step after a look around. */
  resume(): void {
    this.show(this.index());
  }

  choose(choice: TutorialChoice): void {
    this.finished();
    if ('part' in choice) this.play({ part: choice.part });
    // One of the real screens, so going there closes the tutorial.
    else if ('screen' in choice)
      void this.router.navigateByUrl(choice.screen, { replaceUrl: this.pages > 0 });
    else this.leave();
  }

  /** Closes the tutorial and goes back to where it was started. */
  leave(): void {
    this.leaving = true;
    if (this.router.url === this.origin) this.close();
    else if (this.pages === 1) this.location.back();
    else void this.router.navigateByUrl(this.origin, { replaceUrl: true });
  }

  readonly app: TutorialApp = (() => {
    const was = () => this.was;
    return {
      store: this.store,
      themes: this.themes,
      get was() {
        return was();
      },
      shows: (selector) => !!this.find([selector]),
      count: (selector) => this.doc.querySelectorAll(selector).length,
      setView: (view) => {
        if ((getItem(VIEW_KEY) ?? 'pitch') !== view) rewritePad(VIEW_KEY, view);
      },
      addSave: (save) => {
        if (this.library.saves().some((s) => s.id === save.id)) return;
        this.library.add([{ save, plans: null }]);
      },
    };
  })();

  /** The first thing on screen that one of the selectors matches. */
  find(selectors: string[] | undefined): HTMLElement | null {
    for (const selector of selectors ?? []) {
      for (const el of this.doc.querySelectorAll<HTMLElement>(selector)) {
        const { width, height } = el.getBoundingClientRect();
        if (width && height) return el;
      }
    }
    return null;
  }

  private show(index: number): void {
    const part = this.part()!;
    const step = part.steps[index];
    this.index.set(index);
    this.visit.update((n) => n + 1);
    this.done.set(false);
    this.tutorial.remember({
      answered: true,
      open: true,
      at: { part: part.id, step: step.id },
    });

    this.store.closeAdd();
    this.store.closeEditor();
    this.store.editingFormation.set(null);
    this.store.selectedId.set(null);
    if (!step.anySeason) this.store.setSeason(this.store.baseSeason());
    part.before?.(this.app);
    const other = this.store.save().id !== SAMPLE_SAVE.id;
    if (other || (step.needs && !step.needs(this.app))) this.sandbox.open();
    step.before?.(this.app);
    this.was = this.now();

    this.away.set(false);
    if (this.onScreen(this.router.url)) {
      if (part.fresh) this.tutorial.redraw();
      return;
    }
    const added = this.pages > 0;
    if (!added) this.pages = 1;
    void this.router.navigateByUrl(step.route, { replaceUrl: added, info: OWN });
  }

  private now(): Before {
    return {
      save: this.store.save(),
      formationId: this.store.formationId(),
      lineupId: this.store.lineupId(),
      lineups: this.store.lineups().length,
      slots: this.store.plan().slots,
      season: this.store.season(),
      look: this.themes.look(),
    };
  }

  private onScreen(url: string): boolean {
    return pathOf(url) === this.step()?.route;
  }

  /** Every way of leaving a screen comes through here, before the next one is built. */
  private onLeave(event: NavigationStart): void {
    if (this.router.currentNavigation()?.extras.info === OWN) return;
    const path = pathOf(event.url);
    const backOut =
      event.navigationTrigger === 'popstate' &&
      path === pathOf(this.origin) &&
      !this.onScreen(event.url);
    if (this.leaving || backOut) {
      this.close(true);
    } else if (REAL_SCREENS.includes(path) && !this.onScreen(event.url)) {
      this.returnTo = '';
      this.close(true);
    } else {
      // Back or Forward: there's no telling how far the start is any more.
      this.pages += event.navigationTrigger === 'popstate' ? Infinity : 1;
    }
  }

  private finished(): void {
    const id = this.part()!.id;
    const done = this.tutorial.progress().done ?? [];
    this.tutorial.remember({ at: undefined, done: [...new Set([...done, id])] });
  }

  private close(moving = false): void {
    const { returnTo } = this;
    this.part.set(null);
    this.away.set(false);
    // Staying on this screen: nothing typed or opened during the tutorial stays on it.
    if (!moving) this.tutorial.redraw();
    this.sandbox.close();
    this.tutorial.remember({ open: false });
    this.tutorial.playing.set(null);
    this.goodbye.set(
      this.store.hasSave()
        ? `You’re back on ${this.store.save().name}. The tutorial stays in the Guide.`
        : 'The tutorial stays in the Guide if you want it again.',
    );
    if (!moving) {
      this.focus(returnTo);
      return;
    }
    const sub = this.router.events.subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      sub.unsubscribe();
      this.focus(returnTo);
    });
  }

  /** What the tutorial was started from, or the screen's title. */
  private focus(selector: string): void {
    setTimeout(() => {
      const el = selector ? this.find([selector]) : null;
      const to = el ?? this.find(['.page h1', 'h1']);
      if (!to) return;
      if (!el) to.tabIndex = -1;
      to.focus({ preventScroll: true });
    });
  }
}

/** The next part, their own squad for anyone who has none yet, or that's it. */
function waysOn(part: TutorialPart): TutorialChoice[] {
  const next = PARTS[PARTS.indexOf(part) + 1];
  return [
    ...(next ? [{ label: `Next: ${next.title}`, part: next.id }] : []),
    { label: 'Add my own squad', screen: '/import', when: 'new' },
    { label: 'Finish', finish: true },
  ];
}

function pathOf(url: string): string {
  return url.split(/[?#]/)[0];
}
