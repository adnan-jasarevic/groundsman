export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Between the card and what it points at. */
const GAP = 16;
/** Between the card and the edge of the window. */
const EDGE = 12;
const PHONE_WIDTH = 760;

export interface Spot {
  left: number;
  top: number;
  /** False when there was no room beside what it points at, so it covers part of it. */
  clear: boolean;
}

/**
 * Finds a place for the card next to what it points at, without covering that
 * or, if there's a way, the `also` boxes. Without a target it goes in the middle.
 */
export function placeCard(target: Box | null, also: Box[], card: Size, view: Size): Spot {
  const maxLeft = Math.max(EDGE, view.width - card.width - EDGE);
  const maxTop = Math.max(EDGE, view.height - card.height - EDGE);
  const clampLeft = (left: number) => Math.min(Math.max(left, EDGE), maxLeft);
  const clampTop = (top: number) => Math.min(Math.max(top, EDGE), maxTop);
  if (!target) {
    return {
      left: clampLeft((view.width - card.width) / 2),
      top: clampTop((view.height - card.height) / 2),
      clear: true,
    };
  }

  const middle = clampLeft(target.left + (target.width - card.width) / 2);
  const level = clampTop(target.top + (target.height - card.height) / 2);
  const right = { left: target.left + target.width + GAP, top: level };
  const left = { left: target.left - card.width - GAP, top: level };
  const below = { left: middle, top: target.top + target.height + GAP };
  const above = { left: middle, top: target.top - card.height - GAP };
  const all = [target, ...also];
  const belowAll = { left: middle, top: Math.max(...all.map((b) => b.top + b.height)) + GAP };
  const aboveAll = { left: middle, top: Math.min(...all.map((b) => b.top)) - card.height - GAP };
  const beside = view.width <= PHONE_WIDTH ? [] : [right, left];
  const places = [...beside, below, above, belowAll, aboveAll];

  const fits = places.filter(
    (p) => p.left >= EDGE && p.left <= maxLeft && p.top >= EDGE && p.top <= maxTop,
  );
  const best = fits.find((p) => !also.some((box) => overlap({ ...p, ...card }, box))) ?? fits[0];
  if (best) return { ...best, clear: true };

  // Nowhere clear: the end of the window that hides the least of it.
  const ends = [EDGE, maxTop].map((top) => ({ left: middle, top }));
  const hides = ends.map((p) => overlap({ ...p, ...card }, target));
  return { ...ends[hides[0] < hides[1] ? 0 : 1], clear: Math.min(...hides) === 0 };
}

/** The area two boxes share. */
export function overlap(a: Box, b: Box): number {
  const width = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const height = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return Math.max(0, width) * Math.max(0, height);
}
