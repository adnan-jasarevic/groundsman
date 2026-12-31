import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BoardLines, linePath, pitchMarkings, pitchStrokes } from './board-lines';

/** Every point of a path, stroke by stroke. */
const points = (path: string) =>
  path
    .split('M')
    .slice(1)
    .map((run) => run.split('L').map((p) => p.split(' ').map(Number)));

/** A pitch with a position in the middle of it, over the centre circle and the halfway line. */
@Component({
  imports: [BoardLines],
  template: `<div class="pitch">
    <app-board-lines [painted]="painted()" />
    @if (taken()) {
      <section class="slot"><h2 class="slot-head">MC</h2></section>
    }
  </div>`,
})
class Pitch {
  readonly painted = signal(true);
  readonly taken = signal(false);
}

describe('Board lines', () => {
  it('draws the same pitch every time, inside the board', () => {
    const strokes = pitchStrokes(1000, 700);
    expect(pitchStrokes(1000, 700)).toEqual(strokes);
    for (const [x, y] of strokes.flat()) {
      expect(x).toBeGreaterThan(-5);
      expect(x).toBeLessThan(1005);
      expect(y).toBeGreaterThan(-5);
      expect(y).toBeLessThan(705);
    }
  });

  it('follows the size of the board', () => {
    const lowest = (h: number) =>
      Math.max(
        ...pitchStrokes(1000, h)
          .flat()
          .map(([, y]) => y),
      );
    expect(lowest(1200) - lowest(700)).toBeCloseTo(500, -1);
  });

  it('draws every stroke from end to end in one go', () => {
    const { lines, net } = pitchMarkings(1000, 700);
    for (const strokes of [pitchStrokes(1000, 700), lines, net]) {
      const runs = points(linePath(strokes));
      expect(runs.map((run) => run.length)).toEqual(strokes.map((stroke) => stroke.length));
    }
    expect(
      linePath([
        [
          [10, 10],
          [20, 10],
        ],
      ]),
    ).toBe('M10.0 10.0L20.0 10.0');
  });

  it('paints the same half twice, inside the pitch', () => {
    const { lines, net } = pitchMarkings(1000, 700);
    const all = [...lines, ...net].flat();
    const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)];
    expect(Math.min(...xs)).toBeGreaterThan(0);
    expect(Math.min(...ys)).toBeGreaterThan(0);
    expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(1000);
    expect(Math.min(...ys) + Math.max(...ys)).toBeCloseTo(700);
  });

  describe('on the pitch', () => {
    let resize: (width: number, height: number) => void;

    beforeEach(() => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(report: (entries: { contentRect: object }[]) => void) {
            resize = (width, height) => report([{ contentRect: { width, height } }]);
          }
          observe = vi.fn();
          disconnect = vi.fn();
        },
      );
    });
    afterEach(() => vi.unstubAllGlobals());

    const drawn = (el: HTMLElement) =>
      [...el.querySelectorAll('path')].map((path) => path.getAttribute('d'));

    it('keeps the lines whole whatever stands on them', async () => {
      const fixture = TestBed.createComponent(Pitch);
      await fixture.whenStable();
      const el: HTMLElement = fixture.nativeElement;
      const { lines, net } = pitchMarkings(1000, 700);
      for (const [painted, whole] of [
        [true, [linePath(net), linePath(lines)]],
        [false, [linePath(pitchStrokes(1000, 700))]],
      ] as const) {
        for (const taken of [false, true]) {
          fixture.componentInstance.painted.set(painted);
          fixture.componentInstance.taken.set(taken);
          resize(1000, 700);
          await fixture.whenStable();
          expect(!!el.querySelector('.slot')).toBe(taken);
          expect(drawn(el)).toEqual(whole);
        }
      }
    });

    it('draws them again when the pitch changes size', async () => {
      const fixture = TestBed.createComponent(Pitch);
      await fixture.whenStable();
      expect(drawn(fixture.nativeElement)).toEqual([]);
      for (const [width, height] of [
        [1000, 700],
        [360, 640],
      ]) {
        resize(width, height);
        await fixture.whenStable();
        expect(drawn(fixture.nativeElement).at(-1)).toBe(
          linePath(pitchMarkings(width, height).lines),
        );
      }
    });
  });
});
