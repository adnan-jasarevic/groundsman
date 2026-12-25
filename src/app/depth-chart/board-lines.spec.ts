import { fadedPaths, pitchMarkings, pitchStrokes, wipedPath } from './board-lines';

/** Every point of a path, stroke by stroke. */
const points = (path: string) =>
  path
    .split('M')
    .slice(1)
    .map((run) => run.split('L').map((p) => p.split(' ').map(Number)));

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

  it('never runs through anything written on it', () => {
    const strokes = pitchStrokes(1000, 700);
    const holes = [
      { left: 300, top: 320, right: 560, bottom: 420 },
      { left: 0, top: 80, right: 200, bottom: 180 },
    ];
    const runs = points(wipedPath(strokes, holes));
    expect(runs.length).toBeGreaterThan(points(wipedPath(strokes, [])).length);
    for (const [x, y] of runs.flat()) {
      for (const h of holes) {
        expect(x > h.left && x < h.right && y > h.top && y < h.bottom).toBe(false);
      }
    }
  });

  it('leaves nothing of a line that is covered from end to end', () => {
    const line: [number, number][] = [
      [10, 10],
      [20, 10],
    ];
    expect(wipedPath([line], [{ left: 0, top: 0, right: 40, bottom: 20 }])).toBe('');
    expect(wipedPath([line], [])).toBe('M10.0 10.0L20.0 10.0');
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

  it('fades painted lines out before anything written on them', () => {
    const line: [number, number][] = Array.from({ length: 101 }, (_, i) => [i * 3, 50]);
    const hole = { left: 100, top: 40, right: 200, bottom: 60 };
    const paths = fadedPaths([line], [hole]);
    for (const [x] of paths.flatMap((p) => points(p).flat())) {
      expect(x <= hole.left || x >= hole.right).toBe(true);
    }
    expect(paths.every((p) => p !== '')).toBe(true);
    const nearest = (p: string) =>
      Math.max(
        ...points(p)
          .flat()
          .map(([x]) => x)
          .filter((x) => x < 150),
      );
    expect(nearest(paths[0])).toBeGreaterThan(nearest(paths.at(-1)!));
  });
});
