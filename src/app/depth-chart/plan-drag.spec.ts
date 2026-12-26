import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { placeAt, PlanDrag, PlanDragState, PlanDrop, Zone } from './plan-drag';

const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

/** A card 200 wide with a 30 high header and three tiers of 27. */
const card = (id: string, left: number, top: number): Zone => ({
  id,
  box: box(left, top, 200, 111),
  places: [0, 1, 2].map((i) => box(left, top + 30 + i * 27, 200, 27)),
});

describe('placeAt', () => {
  const zones = [
    card('st', 0, 0),
    card('amc', 0, 200),
    { id: 'bench', box: box(400, 0, 200, 600), places: [] },
  ];

  it('gives the tier under the pointer', () => {
    expect(placeAt(zones, 50, 40, null)).toEqual({ zone: 'st', index: 0 });
    expect(placeAt(zones, 50, 270, null)).toEqual({ zone: 'amc', index: 1 });
    expect(placeAt(zones, 500, 300, null)).toEqual({ zone: 'bench', index: 0 });
  });

  it('takes the whole card, and a little around it, as the target', () => {
    expect(placeAt(zones, 50, 5, null)).toEqual({ zone: 'st', index: 0 });
    expect(placeAt(zones, 205, 100, null)).toEqual({ zone: 'st', index: 2 });
    expect(placeAt(zones, 50, 121, null)).toEqual({ zone: 'st', index: 2 });
    expect(placeAt(zones, 50, 155, null)).toBeNull();
    expect(placeAt(zones, 300, 100, null)).toBeNull();
  });

  it('holds on to a tier until the pointer is clearly past its edge', () => {
    const backup = { zone: 'st', index: 1 };
    expect(placeAt(zones, 50, 55, backup)).toEqual(backup);
    expect(placeAt(zones, 50, 87, backup)).toEqual(backup);
    expect(placeAt(zones, 50, 92, backup)).toEqual({ zone: 'st', index: 2 });
  });

  it('gives the nearest magnet when a position lays them side by side', () => {
    // The starter on the left, two covers one above the other on the right.
    const magnets: Zone[] = [
      {
        id: 'st',
        box: box(0, 0, 260, 120),
        places: [box(0, 24, 112, 94), box(116, 24, 144, 42), box(116, 76, 144, 42)],
      },
    ];
    expect(placeAt(magnets, 50, 100, null)).toEqual({ zone: 'st', index: 0 });
    expect(placeAt(magnets, 180, 40, null)).toEqual({ zone: 'st', index: 1 });
    expect(placeAt(magnets, 180, 100, null)).toEqual({ zone: 'st', index: 2 });
    expect(placeAt(magnets, 180, 5, null)).toEqual({ zone: 'st', index: 1 });
    // Just past the starter's edge it still holds; further on the cover takes over.
    const starter = { zone: 'st', index: 0 };
    expect(placeAt(magnets, 115, 40, starter)).toEqual(starter);
    expect(placeAt(magnets, 125, 40, starter)).toEqual({ zone: 'st', index: 1 });
  });
});

@Component({
  imports: [PlanDrag],
  template: `
    <div appPlanDrag [(drag)]="drag" (dropped)="drops.push($event)">
      <div data-drop="st" data-box="0,0,200,54">
        <div data-places>
          <div data-drag="p1" data-from="st" data-box="0,0,200,27">
            <button type="button" (click)="clicks.set(clicks() + 1)">One</button>
            <button type="button" data-no-drag>Up</button>
          </div>
          <div data-box="0,27,200,27">Open</div>
        </div>
      </div>
      <div data-drop="amc" data-box="0,200,200,54">
        <div data-places>
          <div data-box="0,200,200,27">Open</div>
          <div data-box="0,227,200,27">Open</div>
        </div>
      </div>
      @if (dock()) {
        <p data-drop="bench" data-pinned data-box="0,560,200,40">Bench</p>
      }
    </div>
    <nav data-over-plan data-box="0,230,200,30"></nav>
    <aside data-over-plan="sheet" data-box="0,0,200,400" [style.position]="sheet()"></aside>
  `,
})
class Board {
  readonly drag = signal<PlanDragState | null>(null);
  readonly drops: PlanDrop[] = [];
  readonly clicks = signal(0);
  readonly dock = signal(false);
  readonly sheet = signal('static');
}

describe('PlanDrag', () => {
  let fixture: ComponentFixture<Board>;
  let board: Board;
  const ghost = () => document.querySelector('.drag-ghost');

  function fire(target: EventTarget, type: string, x: number, y: number, init = {}) {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        isPrimary: true,
        pointerId: 1,
        pointerType: 'mouse',
        ...init,
      }),
    );
  }

  const button = (n = 0) => fixture.nativeElement.querySelectorAll('button')[n] as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await fixture.whenStable();
  };

  beforeEach(async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const [x, y, w, h] = (this.dataset['box'] ?? '0,0,0,0').split(',').map(Number);
      return new DOMRect(x, y, w, h);
    });
    fixture = TestBed.createComponent(Board);
    board = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => vi.restoreAllMocks());

  it('leaves a shaky click alone', () => {
    fire(button(), 'pointerdown', 50, 10);
    fire(window, 'pointermove', 53, 12);
    expect(board.drag()).toBeNull();
    fire(window, 'pointerup', 53, 12);
    button().click();
    expect(board.clicks()).toBe(1);
  });

  it('drops on the place under the pointer without clicking the player', async () => {
    fire(button(), 'pointerdown', 50, 10);
    fire(window, 'pointermove', 60, 20);
    expect(board.drag()).toEqual({ id: 'p1', from: 'st', over: null });
    expect(ghost()).not.toBeNull();
    await settle();
    fire(window, 'pointermove', 60, 215);
    await settle();
    expect(board.drag()!.over).toEqual({ zone: 'amc', index: 0 });
    fire(window, 'pointerup', 60, 215, { altKey: true });
    button().click();
    await settle();
    expect(board.drops).toEqual([{ id: 'p1', from: 'st', to: 'amc', index: 0, altKey: true }]);
    expect(board.clicks()).toBe(0);
    expect(board.drag()).toBeNull();
    expect(ghost()).toBeNull();
  });

  it('drops nothing through what lies over the plan', async () => {
    fire(button(), 'pointerdown', 50, 10);
    fire(window, 'pointermove', 60, 20);
    await settle();
    fire(window, 'pointermove', 60, 245);
    await settle();
    expect(board.drag()!.over).toBeNull();
    fire(window, 'pointerup', 60, 245);
    await settle();
    expect(board.drops).toEqual([]);
  });

  it('drops nothing through the details while they are a sheet over the plan', async () => {
    for (const [position, drops] of [
      ['fixed', 0],
      ['static', 1],
    ] as const) {
      board.sheet.set(position);
      await fixture.whenStable();
      fire(button(), 'pointerdown', 50, 10);
      fire(window, 'pointermove', 60, 20);
      await settle();
      fire(window, 'pointermove', 60, 210);
      await settle();
      fire(window, 'pointerup', 60, 210);
      await settle();
      expect(board.drops.length).toBe(drops);
    }
  });

  it('takes a finger below the bench dock for the dock', async () => {
    board.dock.set(true);
    await fixture.whenStable();
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    fire(button(), 'pointerdown', 50, 10, { pointerType: 'touch' });
    vi.advanceTimersByTime(600);
    vi.useRealTimers();
    await settle();
    fire(window, 'pointermove', 60, window.innerHeight - 5, { pointerType: 'touch' });
    await settle();
    expect(board.drag()!.over).toEqual({ zone: 'bench', index: 0 });
    fire(window, 'pointercancel', 60, 20, { pointerType: 'touch' });
  });

  it('puts the player back when let go outside, or on Escape', async () => {
    for (const end of ['outside', 'Escape']) {
      fire(button(), 'pointerdown', 50, 10);
      fire(window, 'pointermove', 60, 20);
      await settle();
      fire(window, 'pointermove', 60, 240);
      await settle();
      if (end === 'Escape') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      else fire(window, 'pointermove', 600, 400);
      fire(window, 'pointerup', 600, 400);
      await settle();
      expect(board.drops, end).toEqual([]);
      expect(board.drag(), end).toBeNull();
      expect(ghost(), end).toBeNull();
    }
  });

  it('never starts from a button marked data-no-drag', () => {
    fire(button(1), 'pointerdown', 150, 10);
    fire(window, 'pointermove', 150, 60);
    expect(board.drag()).toBeNull();
  });

  it('needs a long press on touch, and lets a swipe scroll', async () => {
    vi.useFakeTimers();
    const touch = { pointerType: 'touch' };
    fire(button(), 'pointerdown', 50, 10, touch);
    fire(window, 'pointermove', 50, 40, touch);
    vi.advanceTimersByTime(400);
    expect(board.drag()).toBeNull();
    fire(button(), 'pointerdown', 50, 10, touch);
    fire(window, 'pointermove', 52, 12, touch);
    vi.advanceTimersByTime(400);
    expect(board.drag()?.id).toBe('p1');
    vi.useRealTimers();
    fire(window, 'pointercancel', 52, 12, touch);
    await settle();
    expect(ghost()).toBeNull();
  });

  it('clears up when the page goes away mid-drag', () => {
    fire(button(), 'pointerdown', 50, 10);
    fire(window, 'pointermove', 60, 20);
    expect(ghost()).not.toBeNull();
    fixture.destroy();
    expect(ghost()).toBeNull();
  });

  it('forgets a press whose end it never saw', () => {
    fire(button(), 'pointerdown', 50, 10, { ctrlKey: true });
    fire(window, 'pointermove', 90, 60, { buttons: 0 });
    expect(board.drag()).toBeNull();
    expect(ghost()).toBeNull();
    fire(button(), 'pointerdown', 50, 10);
    fire(window, 'pointermove', 60, 20);
    expect(board.drag()?.id).toBe('p1');
    fire(window, 'pointercancel', 60, 20);
  });
});
