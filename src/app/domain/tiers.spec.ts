import { firstOpen, fitTiers, GAP, lastOpen, playersOf, putAt, without } from './tiers';

/** "-ab" for an open tier above a and b. */
const tiers = (text: string) => [...text].map((c) => (c === '-' ? GAP : c));
const text = (ids: string[]) => ids.map((id) => id || '-').join('');
const put = (before: string, id: string, tier: number) => text(putAt(tiers(before), id, tier));
const take = (before: string, id: string) => text(without(tiers(before), (x) => x === id));

describe('open tiers', () => {
  it('fills an open tier without moving anyone', () => {
    expect(put('a', 'x', 2)).toBe('a-x');
    expect(put('', 'x', 1)).toBe('-x');
    expect(put('-ab', 'x', 0)).toBe('xab');
    expect(put('a-b', 'x', 1)).toBe('axb');
  });

  it('leaves open the tier a player came from when they drop to an open one', () => {
    expect(put('a', 'a', 1)).toBe('-a');
    expect(put('ab', 'b', 2)).toBe('a-b');
    expect(put('ab', 'a', 2)).toBe('-ba');
    expect(put('-ab', 'b', 0)).toBe('ba');
    expect(put('-ab', 'a', 0)).toBe('a-b');
  });

  it('moves others down at a filled tier, as far as the next open one', () => {
    expect(put('abc', 'x', 1)).toBe('axbc');
    expect(put('a-b', 'x', 0)).toBe('xab');
    expect(put('ab-cd', 'x', 1)).toBe('axbcd');
    expect(put('-ab', 'x', 1)).toBe('-xab');
  });

  it('reorders players without changing how many tiers are used', () => {
    expect(put('abc', 'a', 1)).toBe('bac');
    expect(put('abc', 'a', 2)).toBe('bca');
    expect(put('abc', 'c', 0)).toBe('cab');
    expect(put('-ab', 'a', 2)).toBe('-ba');
    expect(put('-ab', 'b', 1)).toBe('-ba');
    expect(put('abc', 'b', 1)).toBe('abc');
  });

  it('moves everyone below up when a player comes off, and keeps open tiers above', () => {
    expect(take('abc', 'a')).toBe('bc');
    expect(take('-abc', 'a')).toBe('-bc');
    expect(take('a-b', 'a')).toBe('-b');
    expect(take('ab-c', 'a')).toBe('b-c');
    expect(take('a-b', 'b')).toBe('a');
    expect(take('-a', 'a')).toBe('');
  });

  it('closes the lowest open tiers to fit, and only then cuts players', () => {
    expect(text(fitTiers(tiers('-ab'), 2))).toBe('ab');
    expect(text(fitTiers(tiers('-a-b'), 3))).toBe('-ab');
    expect(text(fitTiers(tiers('-abc'), 2))).toBe('ab');
    expect(text(fitTiers(tiers('-a'), 2))).toBe('-a');
  });

  it('counts players, and finds the first open tier', () => {
    expect(playersOf(tiers('-a-b'))).toEqual(['a', 'b']);
    expect([firstOpen(tiers('a-b')), firstOpen(tiers('ab')), firstOpen([])]).toEqual([1, 2, 0]);
  });

  it('finds the last open tier, and none in a full position', () => {
    const last = (before: string, depth: number) => lastOpen(tiers(before), depth);
    expect([last('', 3), last('ab', 3), last('-ab', 3), last('a-b', 3)]).toEqual([2, 2, 0, 1]);
    expect([last('abc', 3), last('--ab', 4)]).toEqual([-1, 1]);
  });
});
