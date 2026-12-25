import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Icon } from '../ui/icon';
import { PARTS } from './parts';
import { Box, placeCard, Spot } from './place-card';
import { Sandbox } from './sandbox';
import { TutorialRunner } from './tutorial-runner';
import { TutorialStore } from './tutorial-store';

/** How long to wait for a screen to load before showing the card without its target. */
const PATIENCE = 1500;
const GOODBYE = 6000;
/** How long a smooth scroll and a screen drawn again take at most. */
const SETTLED = 700;
/** In frames. */
const STEADY = 3;
/** The ring sits this far outside what it marks. */
const RING = 6;
const FOCUSABLE = 'button:not(:disabled), select, input, a[href]';

/** The offer to first-time visitors, and the card and ring that take them round. */
@Component({
  selector: 'app-tutorial',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  providers: [TutorialRunner, Sandbox],
  template: `
    @if (tutorial.offering()) {
      <dialog
        #offer
        class="confirm"
        aria-labelledby="offer-title"
        aria-describedby="offer-text"
        (close)="tutorial.decline()"
      >
        <form (submit)="$event.preventDefault(); accept()">
          @if (halfway(); as part) {
            <h2 id="offer-title">Carry on with the tutorial?</h2>
            <p id="offer-text">
              You were partway through {{ part }}. It picks up where you left off.
            </p>
          } @else {
            <h2 id="offer-title">Welcome to Groundsman</h2>
            <div id="offer-text" class="offer">
              <p>
                It plans your Football Manager squad: who plays where, who covers for them, and
                where you’ll be short in later seasons.
              </p>
              <p>
                Want a quick look round first? It takes a minute or two on a made-up squad, and you
                can leave at any point.
              </p>
            </div>
          }
          <div class="confirm-actions">
            <button type="button" class="btn" (click)="offer.close()">Not now</button>
            <button type="submit" class="btn primary" autofocus>
              {{ halfway() ? 'Carry on' : 'Show me round' }}
            </button>
          </div>
        </form>
      </dialog>
    }

    @if (runner.part(); as part) {
      @if (runner.away()) {
        <section class="card away" aria-label="Tutorial" [class.off]="covered()">
          <p>The tutorial is waiting. You’re still on the made-up squad, so look around.</p>
          <div class="foot">
            <button type="button" class="quiet" (click)="runner.leave()">Leave the tutorial</button>
            <button type="button" class="main" (click)="runner.resume()">
              Back to the tutorial
            </button>
          </div>
        </section>
      } @else if (runner.words(); as step) {
        <div aria-hidden="true" [class.off]="covered() || !ready()">
          @if (ring(); as r) {
            @for (visit of [runner.visit()]; track visit) {
              <div
                class="ring"
                [class.dim]="!step.task && !runner.step()?.lit"
                [style.left.px]="r.left"
                [style.top.px]="r.top"
                [style.width.px]="r.width"
                [style.height.px]="r.height"
              ></div>
            }
          } @else if (!runner.step()?.lit) {
            <div class="scrim"></div>
          }
          @if (toRing(); as r) {
            <div
              class="ring to"
              [style.left.px]="r.left"
              [style.top.px]="r.top"
              [style.width.px]="r.width"
              [style.height.px]="r.height"
            ></div>
          }
        </div>
        @for (visit of [runner.visit()]; track visit) {
          <section
            #card
            class="card"
            role="dialog"
            aria-labelledby="tutorial-title"
            aria-describedby="tutorial-text"
            tabindex="-1"
            [class.off]="covered() || !ready()"
            [style.left.px]="spot().left"
            [style.top.px]="spot().top"
          >
            <h2 id="tutorial-title">{{ step.title }}</h2>
            <div id="tutorial-text" class="text">
              @for (p of step.text; track $index) {
                <p>{{ p }}</p>
              }
              @if (step.task; as task) {
                @if (!runner.done()) {
                  <p class="task">{{ task.text }}</p>
                  @if (task.other) {
                    <p class="other">{{ task.other }}</p>
                  }
                }
              }
            </div>
            @if (step.task && !runner.done()) {
              <button type="button" class="quiet where" data-first (click)="pointOut()">
                Show me where
              </button>
            }
            <p class="done" role="status">
              @if (runner.done() && step.task) {
                <app-icon name="check" [size]="18" /><span>{{ step.task.after }}</span>
              }
            </p>
            @if (runner.choices(); as choices) {
              <div class="choices">
                @for (choice of choices; track choice.label; let first = $first) {
                  <button
                    type="button"
                    [class]="first ? 'main' : 'plain'"
                    [attr.data-first]="first || null"
                    (click)="runner.choose(choice)"
                  >
                    {{ choice.label }}
                  </button>
                }
              </div>
            }
            <div class="foot">
              <span class="count"
                >{{ runner.index() + 1 }} of {{ part.steps.length
                }}<span class="sr-only">, {{ part.title }}</span></span
              >
              @if (!runner.choices()) {
                <button type="button" class="quiet" (click)="runner.leave()">
                  Skip<span class="sr-only"> the tutorial</span>
                </button>
              }
              <span class="gap"></span>
              @if (runner.index() > 0) {
                <button type="button" class="plain" (click)="runner.back()">Back</button>
              }
              @if (!runner.choices()) {
                <button
                  type="button"
                  [class]="step.task && !runner.done() ? 'plain' : 'main'"
                  [attr.data-first]="!step.task || runner.done() || null"
                  (click)="runner.next()"
                >
                  Next
                </button>
              }
            </div>
          </section>
        }
      }
    }

    <p class="goodbye" role="status" [class.on]="runner.goodbye()">{{ runner.goodbye() }}</p>
  `,
  styleUrl: './tutorial.css',
})
export class Tutorial {
  protected readonly tutorial = inject(TutorialStore);
  protected readonly runner = inject(TutorialRunner);
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);
  private readonly win = this.doc.defaultView!;

  private readonly offer = viewChild<ElementRef<HTMLDialogElement>>('offer');
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');

  /** The part a first-time visitor was cut off in. */
  protected readonly halfway = computed(() => {
    const { open, at } = this.tutorial.progress();
    return open && at ? PARTS.find((p) => p.id === at.part)?.title : undefined;
  });

  protected readonly spot = signal<Spot>(
    { left: 0, top: 0, clear: true },
    { equal: (a, b) => a.left === b.left && a.top === b.top },
  );
  protected readonly ring = signal<Box | null>(null, { equal: sameBox });
  protected readonly toRing = signal<Box | null>(null, { equal: sameBox });
  /** The step has found what it points at, or given up on it. */
  protected readonly ready = signal(false);
  /** One of the app's own sheets is open, or a player is being dragged: out of the way. */
  protected readonly covered = signal(false);

  private frame = 0;
  private since = 0;
  private pressed = false;
  /** What the page was last scrolled to. */
  private shown: HTMLElement | null = null;
  private shownAt = 0;
  /** The target found last, and for how many frames it has been the same. */
  private last: HTMLElement | null = null;
  private steady = 0;
  private settling = false;

  constructor() {
    effect(() => {
      const offer = this.offer()?.nativeElement;
      if (offer && !offer.open) offer.showModal();
    });
    effect(() => {
      const request = this.tutorial.playing();
      // Not from inside the effect: swapping the squad has to run the app's own effects first.
      if (request) setTimeout(() => this.runner.play(request));
    });
    effect(() => {
      this.runner.visit();
      if (!this.runner.part()) return;
      untracked(() => this.begin());
    });
    effect((onCleanup) => {
      if (!this.runner.goodbye()) return;
      const timer = setTimeout(() => this.runner.goodbye.set(''), GOODBYE);
      onCleanup(() => clearTimeout(timer));
    });
    // Ahead of the app's own handlers, so what Escape would close is still open.
    this.doc.addEventListener('keydown', this.onKey, { capture: true });
    inject(DestroyRef).onDestroy(() => {
      this.doc.removeEventListener('keydown', this.onKey, { capture: true });
      this.win.cancelAnimationFrame(this.frame);
    });
  }

  protected accept(): void {
    const { at } = this.tutorial.progress();
    this.tutorial.play(this.halfway() && at ? at : { part: PARTS[0].id });
  }

  /** Scrolls to what the step points at and moves the keyboard there. */
  protected pointOut(): void {
    const el = this.target();
    if (!el) return;
    this.bringIntoView(el);
    const control = el.matches(FOCUSABLE) ? el : el.querySelector<HTMLElement>(FOCUSABLE);
    control?.focus({ preventScroll: true });
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.runner.part()) return;
    // Escape closes these first, or puts a dragged player back.
    if (this.doc.querySelector('dialog[open], .switch-panel, .drag-ghost')) return;
    if ((event.target as Element).matches?.('select')) return;
    event.preventDefault();
    this.runner.leave();
  };

  private begin(): void {
    this.ready.set(false);
    this.pressed = false;
    this.shown = null;
    this.since = this.win.performance.now();
    this.win.cancelAnimationFrame(this.frame);
    this.frame = this.win.requestAnimationFrame(this.follow);
  }

  /**
   * Keeps the ring and the card with what they point at. It looks once a frame,
   * which covers everything that moves it: scrolling, resizing, a screen still
   * loading, or a list drawn again. Nothing is drawn unless something moved.
   */
  private readonly follow = (now: number): void => {
    if (!this.runner.part()) return;
    this.frame = this.win.requestAnimationFrame(this.follow);
    const words = this.runner.words();
    const card = this.card()?.nativeElement;
    this.covered.set(!!this.doc.querySelector('dialog[open], .drag-ghost'));
    const page = this.doc.querySelector<HTMLElement>('.page');
    if (page) page.inert = !this.runner.away() && !!this.runner.step()?.look;
    if (this.runner.away() || !words || !card) return;

    if (!this.pressed) {
      const button = words.press ? this.runner.find([words.press]) : null;
      button?.click();
      this.pressed = !words.press || !!button || now - this.since > PATIENCE;
      if (button) return;
    }
    // Said once the sheet has closed or the player has landed, when it can be seen.
    const free = this.ready() && !this.covered() && !this.runner.done();
    if (free && words.task?.done(this.runner.app)) {
      this.runner.done.set(true);
      this.focusCard();
      return;
    }

    const el = this.target();
    // A sheet or bar may be on its way in, and with it a better target. Wait until it's settled.
    this.steady = el === this.last ? this.steady + 1 : 0;
    this.last = el;
    if (el && el !== this.shown && this.steady < STEADY) return;
    if (words.target && !el && !this.ready() && now - this.since < PATIENCE) return;
    if (el && el !== this.shown && !this.covered()) {
      this.shown = el;
      this.shownAt = now;
      this.settling = true;
      this.bringIntoView(el);
    } else if (el && this.settling && now - this.shownAt > SETTLED) {
      // Once more when all is drawn: a bar or a list that came in later has moved it.
      this.settling = false;
      if (!this.covered()) this.bringIntoView(el);
    }
    this.place(el, card);
    if (!this.ready()) {
      this.ready.set(true);
      this.focusCard();
    }
  };

  private target(): HTMLElement | null {
    const words = this.runner.words();
    const then = this.runner.done() ? words?.task?.then : undefined;
    return this.runner.find(then) ?? this.runner.find(words?.target);
  }

  private place(el: HTMLElement | null, card: HTMLElement): void {
    const box = el ? this.boxOf(el) : null;
    const to = this.runner.done() ? null : this.runner.find(this.runner.words()?.to);
    const toBox = to ? this.boxOf(to) : null;
    this.ring.set(box);
    this.toRing.set(toBox);
    this.spot.set(placeCard(box, toBox ? [toBox] : [], this.sizeOf(card), this.view()));
  }

  /** An element's box with room for the ring, as far as it is inside the window. */
  private boxOf(el: HTMLElement): Box {
    const r = el.getBoundingClientRect();
    const { width, height } = this.view();
    const left = Math.max(r.left - RING, 3);
    const top = Math.max(r.top - RING, 3);
    return {
      left,
      top,
      width: Math.max(0, Math.min(r.right + RING, width - 3) - left),
      height: Math.max(0, Math.min(r.bottom + RING, height - 3) - top),
    };
  }

  private sizeOf(card: HTMLElement) {
    return { width: card.offsetWidth, height: card.offsetHeight };
  }

  private view() {
    return { width: this.doc.documentElement.clientWidth, height: this.win.innerHeight };
  }

  /** Scrolls only when it isn't all in view with room for the card beside it. */
  private bringIntoView(el: HTMLElement): void {
    const card = this.card()?.nativeElement;
    if (!card) return;
    const bars = this.bars();
    if (bars.some((bar) => bar.el.contains(el))) return;
    const head = Math.max(0, ...bars.map((bar) => bar.head));
    const foot = Math.max(0, ...bars.map((bar) => bar.foot));
    const view = this.view();
    let box = el.getBoundingClientRect();
    // A wide table on a small screen scrolls sideways, inside itself.
    if (box.width < view.width && (box.left < 0 || box.right > view.width)) {
      el.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'instant' });
      box = el.getBoundingClientRect();
    }
    let { top: start, bottom: end } = box;
    // Both ends of a drag, when they fit on the screen together.
    const to = this.runner.done() ? null : this.runner.find(this.runner.words()?.to);
    if (to) {
      const other = to.getBoundingClientRect();
      if (Math.max(end, other.bottom) - Math.min(start, other.top) < view.height / 2) {
        start = Math.min(start, other.top);
        end = Math.max(end, other.bottom);
      }
    }
    const size = this.sizeOf(card);
    const { clear } = placeCard(
      { ...this.boxOf(el), top: start - RING, height: end - start + 2 * RING },
      [],
      size,
      view,
    );
    if (clear && start >= head && end <= view.height - foot) return;
    // Where there's no room beside it the card goes underneath, so what it points at goes to the top.
    const room = Math.max(box.left, view.width - box.right);
    const tight = room < size.width + 40 && view.height < size.height * 2 + end - start + 80;
    const top =
      view.width <= 760 || tight
        ? head + 10
        : Math.max(head + 16, (head + view.height - foot - (end - start)) / 2);
    const still = this.win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.win.scrollBy?.({ top: start - top, behavior: still ? 'instant' : 'smooth' });
  }

  /** What the bars that stay at the top and foot of the window take up. */
  private bars(): { el: HTMLElement; head: number; foot: number }[] {
    const height = this.win.innerHeight;
    return [...this.doc.querySelectorAll<HTMLElement>('.rail, .try-bar, .tabbar, .tray')].flatMap(
      (el) => {
        const box = el.getBoundingClientRect();
        const stays = ['sticky', 'fixed'].includes(this.win.getComputedStyle(el).position);
        if (!stays || !box.height || box.height > height / 2) return [];
        return box.top < height / 2
          ? [{ el, head: box.bottom, foot: 0 }]
          : [{ el, head: 0, foot: height - box.top }];
      },
    );
  }

  /** Moves to the step's main button, so the keyboard carries on and the card is read out. */
  private focusCard(): void {
    afterNextRender(
      () => {
        // A sheet that has just closed hands focus back to its button first.
        setTimeout(() => {
          const card = this.card()?.nativeElement;
          if (!card || this.covered()) return;
          const button = card.querySelector<HTMLElement>('[data-first]') ?? card;
          button.focus({ preventScroll: true });
        });
      },
      { injector: this.injector },
    );
  }
}

function sameBox(a: Box | null, b: Box | null): boolean {
  if (!a || !b) return a === b;
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}
