import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Directive,
  ElementRef,
  inject,
  Injector,
  model,
  OnDestroy,
  output,
} from '@angular/core';

/** A place a player can be dropped: a position and tier, or the bench (tier 0). */
export interface DropPlace {
  zone: string;
  index: number;
}

/** The drag in progress: who, the position they were picked up from (null for the side panel), and where they are over. */
export interface PlanDragState {
  id: string;
  from: string | null;
  over: DropPlace | null;
}

export interface PlanDrop {
  id: string;
  from: string | null;
  to: string;
  index: number;
  altKey: boolean;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Zone {
  id: string;
  box: Box;
  /** One box per tier, top to bottom. Empty for the bench. */
  places: Box[];
}

/** A mouse has to travel this far before a press becomes a drag, so a shaky click still selects. */
const START_DISTANCE = 6;
/** Touch: hold this long, without moving further than the slop, to pick a player up. */
const PRESS_DELAY = 280;
const PRESS_SLOP = 8;
/** A card catches drops this far outside its border. */
const MAGNET = 14;
/** The pointer has to go this far past a row's edge before the next tier takes over. */
const STICKY = 4;
/** Scrolling starts this close to the top or bottom of the window, faster nearer the edge. */
const EDGE = 72;
const EDGE_SPEED = 1100;
const SETTLE = 160;
const GHOST_MAX = 320;

/**
 * Drags players around the plan. Put it on the element that holds every card,
 * and mark up the content with:
 *
 * - `data-drag`: a player who can be picked up (the value is their id), with
 *   `data-from` naming the position they're in, if any
 * - `data-over-plan`, anywhere on the page: lies over the plan, so nothing is dropped through it.
 *   Given as "sheet", only while it is fixed over the page
 * - `data-drop`: somewhere to drop (a position id, or the bench), with
 *   `data-places` on the element whose children are its tiers
 * - `data-no-drag`: buttons inside a player's row that never start a drag
 *
 * Every box is measured once when the drag starts. Nothing in the page moves or
 * changes size until the drop, so a move only shifts the dragged copy, which has
 * its own layer.
 */
@Directive({
  selector: '[appPlanDrag]',
  host: {
    '(pointerdown)': 'press($event)',
    '(contextmenu)': 'onContextMenu($event)',
    '(dragstart)': '$event.preventDefault()',
  },
})
export class PlanDrag implements OnDestroy {
  readonly drag = model<PlanDragState | null>(null);
  readonly dropped = output<PlanDrop>();

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);
  private readonly win = this.doc.defaultView!;

  private pointer: number | null = null;
  private touch = false;
  private source: HTMLElement | null = null;
  private start = { x: 0, y: 0 };
  private at = { x: 0, y: 0 };
  private grab = { x: 0, y: 0 };
  private pressTimer = 0;
  private frame = 0;
  private lastFrame = 0;
  private shield: HTMLElement | null = null;
  private ghost: HTMLElement | null = null;
  /** In page coordinates, so scrolling doesn't make them stale. */
  private zones: Zone[] = [];
  /** Pinned to the window, in window coordinates. */
  private pinned: Zone[] = [];
  /** What lies over the plan: a drop there isn't meant for the position underneath. */
  private covers: Box[] = [];
  /** A drag that starts at the edge of the window doesn't scroll until the pointer has left it. */
  private resting = { top: false, bottom: false };
  private listeners = new AbortController();

  constructor() {
    // Has to be there before the touch starts, or the browser scrolls instead of dragging.
    this.host.addEventListener('touchmove', this.holdScroll, { passive: false });
  }

  ngOnDestroy(): void {
    this.host.removeEventListener('touchmove', this.holdScroll);
    this.letGo();
    this.shield?.remove();
  }

  protected press(event: PointerEvent): void {
    if (this.pointer !== null || event.button !== 0 || !event.isPrimary) return;
    const target = event.target as Element;
    const source = target.closest<HTMLElement>('[data-drag]');
    if (!source || target.closest('[data-no-drag]')) return;
    this.pointer = event.pointerId;
    this.touch = event.pointerType === 'touch';
    this.source = source;
    this.start = this.at = { x: event.clientX, y: event.clientY };
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    this.win.addEventListener('pointermove', this.onMove, { signal });
    this.win.addEventListener('pointerup', this.onUp, { signal });
    this.win.addEventListener('pointercancel', this.cancel, { signal });
    this.win.addEventListener('blur', this.cancel, { signal });
    this.win.addEventListener('keydown', this.onKey, { signal, capture: true });
    this.win.addEventListener('scroll', this.requestFrame, { signal, passive: true });
    if (this.touch) this.pressTimer = this.win.setTimeout(() => this.lift(), PRESS_DELAY);
  }

  private readonly onMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointer) return;
    this.at = { x: event.clientX, y: event.clientY };
    if (this.ghost) {
      // The button came up somewhere this window couldn't see.
      if (!this.touch && event.buttons === 0) this.cancel();
      else this.requestFrame();
      return;
    }
    const moved = Math.hypot(this.at.x - this.start.x, this.at.y - this.start.y);
    if (this.touch) {
      if (moved > PRESS_SLOP) this.finish();
    } else if (event.buttons === 0) {
      // The press ended unseen, as when it opened the menu of a Mac's Control-click.
      this.finish();
    } else if (moved >= START_DISTANCE) {
      this.lift();
    }
  };

  private readonly onUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointer) return;
    if (!this.ghost) {
      this.finish();
      return;
    }
    this.at = { x: event.clientX, y: event.clientY };
    this.aim();
    const { id, from, over } = this.drag()!;
    this.swallowClick();
    if (!over) {
      this.cancel();
      return;
    }
    const source = this.source;
    const settle = this.release();
    this.dropped.emit({ id, from, to: over.zone, index: over.index, altKey: event.altKey });
    // The plan has already changed; the copy only glides the last few pixels onto it.
    afterNextRender(
      () => {
        // A position can be on the page twice, on a phone's board: settle on the nearer one.
        const landed = [
          ...this.host.querySelectorAll<HTMLElement>(
            `[data-drop="${over.zone}"] [data-drag="${id}"]`,
          ),
        ].sort((a, b) => this.away(a) - this.away(b))[0];
        settle(landed ?? (from ? null : source));
        if (landed) this.flash(landed);
      },
      { injector: this.injector },
    );
  };

  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.ghost) return;
    event.preventDefault();
    event.stopPropagation();
    // The button is still down: its release would count as a click on whatever is there.
    this.win.addEventListener('pointerup', () => this.swallowClick(), { once: true });
    this.cancel();
  };

  /** Puts everything back; the copy returns to where it was picked up. */
  private readonly cancel = (): void => {
    if (!this.ghost) {
      this.finish();
      return;
    }
    const source = this.source;
    this.release()(source);
  };

  private readonly holdScroll = (event: TouchEvent): void => {
    if (this.ghost && event.cancelable) event.preventDefault();
  };

  /** A long press opens a menu on touch screens; while pressing a player it picks them up instead. */
  protected onContextMenu(event: Event): void {
    if (this.touch && this.pointer !== null) event.preventDefault();
  }

  private lift(): void {
    const source = this.source!;
    const box = source.getBoundingClientRect();
    const height = this.win.innerHeight;
    this.resting = { top: this.start.y < EDGE, bottom: this.start.y > height - EDGE };
    this.buildGhost(source, box);
    this.lastFrame = 0;
    this.drag.set({
      id: source.dataset['drag']!,
      from: source.dataset['from'] ?? null,
      over: null,
    });
    // Once the page shows what can be dropped where, measure it all in one go.
    afterNextRender({ read: () => this.measure() }, { injector: this.injector });
    this.follow();
  }

  private buildGhost(source: HTMLElement, box: DOMRect): void {
    const width = Math.min(box.width, GHOST_MAX);
    // Under the pointer where it was grabbed, or above the finger so it stays visible.
    this.grab = {
      x: Math.min(this.start.x - box.left, width - 24),
      y: this.start.y - box.top + (this.touch ? 44 : 0),
    };
    const copy = source.cloneNode(true) as HTMLElement;
    for (const name of ['data-drag', 'data-from', 'data-row']) copy.removeAttribute(name);
    copy.classList.add('drag-ghost');
    // Cards in crowded rows leave a column out.
    copy.classList.toggle('tight', !!source.closest('.tight'));
    // Keeps the pitch's lettering while it is off the pitch.
    copy.classList.toggle('off-pitch', !!source.closest('.pitch'));
    copy.style.width = `${width}px`;
    copy.style.height = `${box.height}px`;
    // Over the whole window: keeps the cursor steady and stops hover effects underneath.
    const shield = this.doc.createElement('div');
    shield.className = 'drag-shield';
    shield.setAttribute('aria-hidden', 'true');
    shield.inert = true;
    shield.append(copy);
    this.doc.body.append(shield);
    this.shield = shield;
    this.ghost = copy;
  }

  private measure(): void {
    if (!this.ghost) return;
    const { scrollX, scrollY } = this.win;
    this.zones = [];
    this.pinned = [];
    this.covers = [...this.doc.querySelectorAll<HTMLElement>('[data-over-plan]')]
      .filter(
        (el) =>
          el.dataset['overPlan'] !== 'sheet' || this.win.getComputedStyle(el).position === 'fixed',
      )
      .map((el) => toBox(el.getBoundingClientRect(), 0, 0));
    for (const el of this.host.querySelectorAll<HTMLElement>('[data-drop]')) {
      const fixed = 'pinned' in el.dataset;
      const box = toBox(el.getBoundingClientRect(), fixed ? 0 : scrollX, fixed ? 0 : scrollY);
      if (box.right === box.left) continue;
      // The finger is below the name it drags, so the dock reaches down to the edge of the screen.
      if (fixed && this.touch) box.bottom = Math.max(box.bottom, this.win.innerHeight);
      const rows = el.querySelector('[data-places]')?.children ?? [];
      const places = [...rows].map((row) => toBox(row.getBoundingClientRect(), scrollX, scrollY));
      (fixed ? this.pinned : this.zones).push({ id: el.dataset['drop']!, box, places });
    }
    this.requestFrame();
  }

  private readonly requestFrame = (): void => {
    if (this.ghost && !this.frame) this.frame = this.win.requestAnimationFrame(this.onFrame);
  };

  private readonly onFrame = (now: number): void => {
    this.frame = 0;
    if (!this.ghost) return;
    this.follow();
    const scrolling = this.scrollAtEdge(this.lastFrame ? Math.min(now - this.lastFrame, 50) : 16);
    this.lastFrame = scrolling ? now : 0;
    this.aim();
    if (scrolling) this.requestFrame();
  };

  private follow(): void {
    const { x, y } = this.ghostAt();
    this.ghost!.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  private ghostAt() {
    return { x: this.at.x - this.grab.x, y: this.at.y - this.grab.y };
  }

  /** Works out the place under the pointer, and says so only when it changes. */
  private aim(): void {
    const drag = this.drag();
    if (!drag) return;
    const { x, y } = this.at;
    const over =
      placeAt(this.pinned, x, y, drag.over, 0) ??
      (this.covers.some((c) => x >= c.left && x <= c.right && y >= c.top && y <= c.bottom)
        ? null
        : placeAt(this.zones, x + this.win.scrollX, y + this.win.scrollY, drag.over));
    if (over?.zone === drag.over?.zone && over?.index === drag.over?.index) return;
    this.drag.set({ ...drag, over });
  }

  private scrollAtEdge(ms: number): boolean {
    const { y } = this.at;
    const foot = Math.min(this.win.innerHeight, ...this.pinned.map((zone) => zone.box.top));
    const up = EDGE - y;
    const down = y > foot && foot < this.win.innerHeight ? 0 : y - (foot - EDGE);
    if (up <= 0 || y < this.start.y - 12) this.resting.top = false;
    if (down <= 0 || y > this.start.y + 12) this.resting.bottom = false;
    const depth = up > 0 && !this.resting.top ? -up : down > 0 && !this.resting.bottom ? down : 0;
    if (!depth) return false;
    const by = Math.min(1, Math.abs(depth) / EDGE) ** 1.5 * EDGE_SPEED * (ms / 1000);
    const before = this.win.scrollY;
    this.win.scrollBy({ top: Math.sign(depth) * Math.max(1, by), behavior: 'instant' });
    return this.win.scrollY !== before;
  }

  /** Ends the drag and hands back a function that glides the copy to an element, or fades it out. */
  private release(): (to: HTMLElement | null) => void {
    const shield = this.shield!;
    const ghost = this.ghost!;
    const from = this.ghostAt();
    this.shield = this.ghost = null;
    shield.classList.add('settling');
    this.finish();
    return (to) => {
      if (!ghost.animate || this.win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        shield.remove();
        return;
      }
      const box = to?.isConnected ? to.getBoundingClientRect() : { left: from.x, top: from.y };
      const glide = ghost.animate(
        [
          { transform: `translate3d(${from.x}px, ${from.y}px, 0)`, opacity: 1 },
          { opacity: to ? 1 : 0, offset: 0.7 },
          { transform: `translate3d(${box.left}px, ${box.top}px, 0)`, opacity: 0 },
        ],
        { duration: SETTLE, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'forwards' },
      );
      glide.onfinish = glide.oncancel = () => shield.remove();
    };
  }

  private away(el: HTMLElement): number {
    const { top, bottom } = el.getBoundingClientRect();
    return Math.abs((top + bottom) / 2 - this.at.y);
  }

  /** Marks the row a player landed on for a moment. */
  private flash(row: HTMLElement): void {
    if (!row.animate || this.win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colour = getComputedStyle(row).getPropertyValue('--flash') || 'rgb(60 128 70 / 70%)';
    row.animate([{ backgroundColor: colour }, { backgroundColor: 'transparent' }], {
      duration: 700,
      easing: 'ease-out',
    });
  }

  private finish(): void {
    this.letGo();
    if (this.drag()) this.drag.set(null);
  }

  private letGo(): void {
    this.listeners.abort();
    this.win.clearTimeout(this.pressTimer);
    this.win.cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.pointer = null;
    this.source = null;
    this.zones = [];
    this.pinned = [];
  }

  /** Letting go over the player's own row would otherwise also select them. */
  private swallowClick(): void {
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    this.win.addEventListener('click', swallow, { capture: true, once: true });
    this.win.setTimeout(() => this.win.removeEventListener('click', swallow, true), 50);
  }
}

function toBox(rect: DOMRect, dx: number, dy: number): Box {
  return {
    left: rect.left + dx,
    top: rect.top + dy,
    right: rect.right + dx,
    bottom: rect.bottom + dy,
  };
}

/**
 * The place a point means: the card it's on, or the nearest one within the
 * magnet, and the tier closest to it. The tier it was on holds a little longer,
 * so a hand resting on a border doesn't flicker between two.
 */
export function placeAt(
  zones: Zone[],
  x: number,
  y: number,
  current: DropPlace | null,
  magnet = MAGNET,
): DropPlace | null {
  let best: Zone | null = null;
  let nearest = magnet;
  for (const zone of zones) {
    const { left, top, right, bottom } = zone.box;
    const away = Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
    if (away < nearest || away === 0) {
      best = zone;
      nearest = away;
      if (away === 0) break;
    }
  }
  if (!best) return null;
  const { id, places } = best;
  if (!places.length) return { zone: id, index: 0 };
  // Places side by side, as magnets are: the one under the pointer, else the nearest.
  if (places.some((place, i) => i > 0 && place.top < places[i - 1].bottom - 1)) {
    const away = places.map(({ left, top, right, bottom }) =>
      Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom)),
    );
    const index = away.indexOf(Math.min(...away));
    if (current?.zone === id && away[current.index] <= away[index] + STICKY) return current;
    return { zone: id, index };
  }
  const held = current?.zone === id ? places[current.index] : undefined;
  if (held && y > held.top - STICKY && y < held.bottom + STICKY) return current;
  const below = places.findIndex((place) => y < place.bottom);
  return { zone: id, index: below < 0 ? places.length - 1 : below };
}
