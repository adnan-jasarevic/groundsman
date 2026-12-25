import { Box, overlap, placeCard } from './place-card';

const card = { width: 360, height: 240 };
const desktop = { width: 1280, height: 800 };
const phone = { width: 390, height: 844 };
const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  width,
  height,
});

describe('placeCard', () => {
  it('goes in the middle without anything to point at', () => {
    expect(placeCard(null, [], card, desktop)).toEqual({ left: 460, top: 280, clear: true });
  });

  it.each([
    ['at the left', box(0, 300, 200, 60), desktop],
    ['at the right', box(1000, 300, 270, 200), desktop],
    ['at the top', box(200, 10, 800, 40), desktop],
    ['at the foot', box(0, 740, 1280, 60), desktop],
    ['the whole width of a phone', box(12, 100, 366, 220), phone],
    ['the tab bar of a phone', box(3, 780, 384, 61), phone],
  ])('stays inside the window and off a target %s', (_, target, view) => {
    const spot = placeCard(target, [], card, view);
    expect(spot.clear).toBe(true);
    expect(overlap({ ...spot, ...card }, target)).toBe(0);
    expect(spot.left).toBeGreaterThanOrEqual(12);
    expect(spot.top).toBeGreaterThanOrEqual(12);
    expect(spot.left + card.width).toBeLessThanOrEqual(view.width);
    expect(spot.top + card.height).toBeLessThanOrEqual(view.height - 12);
  });

  it('keeps off where to drag to as well', () => {
    const target = box(300, 300, 200, 40);
    const to = box(560, 260, 200, 120);
    const spot = placeCard(target, [to], card, desktop);
    expect(overlap({ ...spot, ...card }, target)).toBe(0);
    expect(overlap({ ...spot, ...card }, to)).toBe(0);
  });

  it('goes past the lower of the two on a phone', () => {
    const target = box(20, 60, 70, 30);
    const to = box(290, 60, 90, 120);
    const spot = placeCard(target, [to], card, phone);
    expect(spot.top).toBe(196);
    expect(overlap({ ...spot, ...card }, to)).toBe(0);
  });

  it('goes beside it on a phone on its side', () => {
    const low = { width: 844, height: 390 };
    const target = box(40, 60, 200, 300);
    const spot = placeCard(target, [], card, low);
    expect(spot.clear).toBe(true);
    expect(spot.left).toBe(256);
  });

  it('hides as little as it can of something that fills the window', () => {
    const spot = placeCard(box(3, 200, 384, 640), [], card, phone);
    expect(spot).toMatchObject({ top: 12, clear: false });
  });
});
