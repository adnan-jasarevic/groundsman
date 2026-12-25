import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  OnDestroy,
  signal,
} from '@angular/core';

export type Point = [x: number, y: number];

/** Somewhere written on: lines stop at its edge. */
export interface Hole {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Space between the lines and the edge of the board. */
const EDGE = 6;
/** Distance between the points of a stroke: short enough to look like one curve. */
const STEP = 6;
/** Bare board left around anything written over a line. */
const CLEAR = 6;
/** The parts of each position rather than its whole box, so a line can pass beside a magnet. */
const PARTS = '.slot > :not(.fate)';
/** Without the heading: a shirt covers a line itself. */
const UNDER_SHIRTS = '.slot > :not(.fate, .slot-head)';
/** Painted lines fade out towards what is written: how far, and how strong each part is. */
const FADE = 12;
const STRENGTH = [0.2, 0.45, 0.7, 1];

/** The pitch as someone draws it by hand: every stroke wavers a little, the same way each time. */
export function pitchStrokes(width: number, height: number): Point[][] {
  let seed = 7;
  const waver = (by: number) => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647 - 0.5) * by;
  };

  const line = (x1: number, y1: number, x2: number, y2: number): Point[] => {
    const parts = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 130));
    const along = (t: number, by: number): Point => [
      x1 + (x2 - x1) * t + waver(by),
      y1 + (y2 - y1) * t + waver(by),
    ];
    let from = along(0, 3);
    const points: Point[] = [from];
    for (let i = 1; i <= parts; i++) {
      const bend = along((i - 0.5) / parts, 2.7);
      const to = along(i / parts, 1.5);
      const steps = Math.max(2, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / STEP));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const u = 1 - t;
        points.push([
          u * u * from[0] + 2 * u * t * bend[0] + t * t * to[0],
          u * u * from[1] + 2 * u * t * bend[1] + t * t * to[1],
        ]);
      }
      from = to;
    }
    return points;
  };

  // Each side overshoots its corner, as a quick hand does.
  const box = (x: number, y: number, w: number, h: number): Point[][] => [
    line(x - 4, y, x + w + 3, y),
    line(x + w, y - 3, x + w, y + h + 4),
    line(x + w + 4, y + h, x - 3, y + h),
    line(x, y + h + 3, x, y - 5),
  ];

  const circle = (cx: number, cy: number, r: number): Point[] => {
    const turn = 2 * Math.PI + 0.2;
    const steps = Math.max(24, Math.ceil((turn * r) / STEP));
    return Array.from({ length: steps + 1 }, (_, i) => {
      const a = -1.4 + (i / steps) * turn;
      const wide = r * (1 + 0.02 * Math.sin(a * 2 + 1) + (i / steps) * 0.03);
      return [cx + Math.cos(a) * wide, cy + Math.sin(a) * wide];
    });
  };

  const centre = width / 2;
  const area = { half: width * 0.27, deep: height * 0.135 };
  return [
    ...box(EDGE, EDGE, width - 2 * EDGE, height - 2 * EDGE),
    line(EDGE, height / 2, width - EDGE, height / 2),
    circle(centre, height / 2, Math.min(width, height) * 0.1),
    ...box(centre - area.half, EDGE, area.half * 2, area.deep),
    ...box(centre - area.half, height - EDGE - area.deep, area.half * 2, area.deep),
  ];
}

/** The strokes as an SVG path, wiped away wherever something is written over them. */
export function wipedPath(strokes: Point[][], holes: Hole[], clear = CLEAR): string {
  const covered = ([x, y]: Point) =>
    holes.some(
      (h) => x > h.left - clear && x < h.right + clear && y > h.top - clear && y < h.bottom + clear,
    );
  let path = '';
  for (const stroke of strokes) {
    let run: Point[] = [];
    const end = () => {
      if (run.length > 1)
        path += 'M' + run.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
      run = [];
    };
    for (const point of stroke) {
      if (covered(point)) end();
      else run.push(point);
    }
    end();
  }
  return path;
}

/** The markings of a real pitch, 68 by 105 metres, each direction to its own scale and the circles round. */
export function pitchMarkings(width: number, height: number): { lines: Point[][]; net: Point[][] } {
  const small = width < 500;
  const left = small ? 7 : 10;
  const goal = small ? 13 : 20;
  const wide = (width - 2 * left) / 68;
  const long = (height - 2 * goal) / 105;
  const centre = width / 2;
  const middle = height / 2;
  const radius = Math.min(9.15 * wide, 9.15 * long * 1.45);

  const through = (...corners: Point[]): Point[] => {
    const points: Point[] = [corners[0]];
    for (let i = 1; i < corners.length; i++) {
      const [x, y] = corners[i - 1];
      const [toX, toY] = corners[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(toX - x, toY - y) / 3));
      for (let s = 1; s <= steps; s++)
        points.push([x + ((toX - x) * s) / steps, y + ((toY - y) * s) / steps]);
    }
    return points;
  };
  const arc = (x: number, y: number, r: number, from: number, to: number): Point[] => {
    const steps = Math.max(6, Math.ceil((Math.abs(to - from) * r) / 3));
    return Array.from({ length: steps + 1 }, (_, i) => {
      const angle = from + ((to - from) * i) / steps;
      return [x + Math.cos(angle) * r, y + Math.sin(angle) * r];
    });
  };
  const spot = (x: number, y: number) => arc(x, y, small ? 1 : 1.4, 0, 2 * Math.PI);

  const right = width - left;
  const quarter = Math.PI / 2;
  const corner = small ? 6 : 9;
  const lines = [
    // Starts along a side, so every corner is joined.
    through(
      [left, middle],
      [left, goal],
      [right, goal],
      [right, height - goal],
      [left, height - goal],
      [left, middle],
    ),
    through([left, middle], [right, middle]),
    arc(centre, middle, radius, 0, 2 * Math.PI),
    spot(centre, middle),
    arc(left, goal, corner, 0, quarter),
    arc(right, goal, corner, quarter, 2 * quarter),
    arc(right, height - goal, corner, 2 * quarter, 3 * quarter),
    arc(left, height - goal, corner, 3 * quarter, 4 * quarter),
  ];
  const net: Point[][] = [];
  for (const [line, into] of [
    [goal, 1],
    [height - goal, -1],
  ]) {
    const box = (half: number, deep: number) =>
      through(
        [centre - half * wide, line],
        [centre - half * wide, line + into * deep * long],
        [centre + half * wide, line + into * deep * long],
        [centre + half * wide, line],
      );
    // The arc is the part of a circle round the spot that lies outside the area.
    const bend = Math.asin(Math.min(0.98, (5.5 * long) / radius));
    const post = 3.66 * wide;
    const deep = line - into * goal * 0.62;
    lines.push(
      box(20.16, 16.5),
      box(9.16, 5.5),
      spot(centre, line + into * 11 * long),
      arc(centre, line + into * 11 * long, radius, into * bend, into * (Math.PI - bend)),
      through(
        [centre - post, line],
        [centre - post, deep],
        [centre + post, deep],
        [centre + post, line],
      ),
    );
    for (let i = 1; i < 9; i++) {
      const x = centre - post + (i * post) / 4.5;
      net.push(through([x, line], [x, deep]));
    }
    net.push(through([centre - post, (line + deep) / 2], [centre + post, (line + deep) / 2]));
  }
  return { lines, net };
}

/** The markings as SVG paths, one for each strength: whole, and fading out near what is written. */
export function fadedPaths(strokes: Point[][], holes: Hole[], clear = CLEAR): string[] {
  const strength = ([x, y]: Point): number => {
    let near = FADE;
    for (const h of holes) {
      const aside = Math.max(h.left - x, 0, x - h.right);
      const above = Math.max(h.top - y, 0, y - h.bottom);
      near = Math.min(near, Math.hypot(aside, above) - clear);
    }
    return near <= 0
      ? -1
      : Math.min(STRENGTH.length - 1, Math.floor((near / FADE) * STRENGTH.length));
  };
  const paths = STRENGTH.map(() => '');
  const at = ([x, y]: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  for (const stroke of strokes) {
    const levels = stroke.map(strength);
    let drawn = -1;
    let heading = NaN;
    for (let i = 1; i < stroke.length; i++) {
      const level = Math.min(levels[i - 1], levels[i]);
      const [from, to] = [stroke[i - 1], stroke[i]];
      const direction = Math.atan2(to[1] - from[1], to[0] - from[0]);
      if (level >= 0) {
        if (level !== drawn) paths[level] += `M${at(from)}`;
        // Straight on: the last point moves along instead of a new one for every step.
        else if (Math.abs(direction - heading) < 1e-6)
          paths[level] = paths[level].slice(0, paths[level].lastIndexOf('L'));
        paths[level] += `L${at(to)}`;
      }
      drawn = level;
      heading = direction;
    }
  }
  return paths;
}

/**
 * The pitch behind the positions: hand-drawn on a tactics board, or the painted
 * markings on grass. Goes inside the pitch, and draws itself again when the
 * pitch or a position in it changes size.
 */
@Component({
  selector: 'app-board-lines',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg aria-hidden="true">
    @for (path of paths(); track $index) {
      <path
        [attr.d]="path.d"
        [attr.class]="path.net ? 'net' : null"
        [attr.opacity]="path.opacity"
      />
    }
  </svg>`,
})
export class BoardLines implements OnDestroy {
  /** Changes whenever the positions may have moved: the formation, the depth, the magnets. */
  readonly layout = input.required<string>();
  /** Painted on grass rather than drawn by hand. */
  readonly painted = input(false);
  /** The headings are shirts, which lie over the lines. */
  readonly underShirts = input(false);

  protected readonly paths = signal<{ d: string; net?: boolean; opacity?: number }[]>([]);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly sizes =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.draw());

  constructor() {
    afterRenderEffect({
      read: () => {
        this.layout();
        const pitch = this.host.parentElement!;
        // Observing reports every size once, so this draws the first time too.
        this.sizes?.disconnect();
        this.sizes?.observe(pitch);
        for (const part of pitch.querySelectorAll(this.parts())) this.sizes?.observe(part);
      },
    });
  }

  ngOnDestroy(): void {
    this.sizes?.disconnect();
  }

  private parts(): string {
    return this.underShirts() ? UNDER_SHIRTS : PARTS;
  }

  private draw(): void {
    const pitch = this.host.parentElement;
    if (!pitch) return;
    const board = pitch.getBoundingClientRect();
    if (!board.width) return;
    const holes = [...pitch.querySelectorAll(this.parts())]
      .map((part) => part.getBoundingClientRect())
      .filter((box) => box.width > 0)
      .map((box) => ({
        left: box.left - board.left,
        top: box.top - board.top,
        right: box.right - board.left,
        bottom: box.bottom - board.top,
      }));
    if (!this.painted()) {
      this.paths.set([{ d: wipedPath(pitchStrokes(board.width, board.height), holes) }]);
      return;
    }
    const { lines, net } = pitchMarkings(board.width, board.height);
    this.paths.set([
      { d: fadedPaths(net, holes).at(-1)!, net: true },
      ...fadedPaths(lines, holes).map((d, i) => ({ d, opacity: STRENGTH[i] })),
    ]);
  }
}
