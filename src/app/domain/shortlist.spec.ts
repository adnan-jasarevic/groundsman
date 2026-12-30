import { formationById } from './formations';
import { DepthPlan, Player } from './models';
import {
  bestFit,
  compareTargets,
  fitsFor,
  matchesFilter,
  NO_FILTER,
  ordinal,
  otherPositions,
  tierText,
} from './shortlist';

const player = (id: string, ability: number, over: Partial<Player> = {}): Player => ({
  id,
  name: `Player ${id}`,
  age: 25,
  nationality: 'ENG',
  positions: { DC: 4 },
  ability,
  potential: ability,
  contractExpires: '2030-06-30',
  ...over,
});

const formation = formationById('4231w');
const squad = [
  player('a', 4),
  player('b', 3),
  player('c', 2.5, { contractExpires: '2027-06-30' }),
  player('d', 3.5),
];
const plan: DepthPlan = {
  formationId: '4231w',
  tiers: 3,
  slots: { dcl: ['a', 'c', 'b'], dcr: ['d'] },
};
const byId = new Map(squad.map((p) => [p.id, p]));
const fits = (target: Player, season = 2026) =>
  fitsFor(target, formation, plan, byId, 2026, season, 'split', 3);

describe('where a target fits', () => {
  const target = player('t', 3, { target: true, positions: { DC: 4, DR: 2, MC: 3 } });

  it('checks every position he plays at Accomplished or better', () => {
    expect(fits(target).map((f) => f.slot.id)).toEqual(['dcl', 'dcr']);
    expect(otherPositions(target, formation)).toEqual(['DR', 'MC']);
  });

  it('keeps players as good or better ahead, and pushes weaker ones down or out', () => {
    const dcl = fits(target)[0];
    expect(dcl.tier).toBe(2);
    expect(dcl.entries.map((e) => [e.player.id, e.tier, e.shift])).toEqual([
      ['a', 0, 'none'],
      ['b', 1, 'none'],
      ['t', 2, 'none'],
      ['c', 3, 'out'],
    ]);
  });

  it('marks a player who moves down but stays in the position', () => {
    const strong = player('s', 3.75, { target: true });
    const dcl = fits(strong)[0];
    expect(dcl.tier).toBe(1);
    expect(dcl.entries.find((e) => e.player.id === 'b')).toMatchObject({ tier: 3, shift: 'out' });
    const dcr = fits(strong)[1];
    expect(dcr.entries.map((e) => [e.player.id, e.tier, e.shift])).toEqual([
      ['s', 0, 'none'],
      ['d', 1, 'down'],
    ]);
  });

  it('leaves out players gone by that season', () => {
    const dcl = fits(target, 2027)[0];
    expect(dcl.entries.map((e) => e.player.id)).toEqual(['a', 'b', 't']);
  });

  it('picks the highest place as his best fit', () => {
    expect(bestFit(fits(target))!.slot.id).toBe('dcr');
    expect(bestFit([])).toBeUndefined();
  });

  it('keeps a tier left open above better players, and uses one up below him', () => {
    const at = (dcr: string[], ability: number) => {
      const open: DepthPlan = { ...plan, slots: { dcr } };
      const him = player('t', ability, { target: true });
      const fit = fitsFor(him, formation, open, byId, 2026, 2026, 'split', 3)[1];
      return fit.entries.map((e) => [e.player.id, e.tier, e.shift]);
    };
    expect(at(['', 'a', 'b'], 4.5)).toEqual([
      ['t', 0, 'none'],
      ['a', 1, 'none'],
      ['b', 2, 'none'],
    ]);
    expect(at(['', 'a'], 2)).toEqual([
      ['a', 1, 'none'],
      ['t', 2, 'none'],
    ]);
    expect(at(['', 'a', 'd'], 2)).toEqual([
      ['t', 0, 'none'],
      ['a', 1, 'none'],
      ['d', 2, 'none'],
    ]);
    expect(at(['a', '', 'b'], 3.5)).toEqual([
      ['a', 0, 'none'],
      ['t', 1, 'none'],
      ['b', 2, 'none'],
    ]);
  });

  it('counts a target already on the plan only once', () => {
    const placed: DepthPlan = { ...plan, slots: { ...plan.slots, dcr: ['t', 'd'] } };
    const all = new Map([...byId, ['t', target]]);
    const dcr = fitsFor(target, formation, placed, all, 2026, 2026, 'split', 3)[1];
    expect(dcr.entries.map((e) => e.player.id)).toEqual(['d', 't']);
  });
});

describe('tier names', () => {
  it('reads as people say them', () => {
    expect([0, 1, 2, 3, 10, 20].map(tierText)).toEqual([
      'Starter',
      '2nd choice',
      '3rd choice',
      '4th choice',
      '11th choice',
      '21st choice',
    ]);
    expect([1, 2, 3, 4, 11, 12, 13, 22].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '22nd',
    ]);
  });
});

describe('sorting and filtering targets', () => {
  it('ties when the sorted value is the same, so the order added holds', () => {
    const [a, b] = [player('a', 3, { age: 20 }), player('b', 3, { age: 30 })];
    expect(compareTargets(a, b, { key: 'ability', dir: -1 })).toBeCloseTo(0);
    expect(compareTargets(a, b, { key: 'priority', dir: 1 })).toBe(0);
  });

  it('orders potential by the top of the range when the bottom is the same', () => {
    const range = player('r', 3, { potential: 3.5, potentialMax: 4.5 });
    const exact = player('e', 3, { potential: 3.5 });
    expect(compareTargets(range, exact, { key: 'potential', dir: -1 })).toBeLessThan(0);
  });

  it('puts targets without a rating last in both directions', () => {
    const unrated = player('u', 0);
    for (const key of ['ability', 'potential'] as const) {
      for (const dir of [1, -1] as const) {
        expect(compareTargets(unrated, player('r', 2), { key, dir })).toBeGreaterThan(0);
      }
    }
  });

  it('counts the best position in a group even below Accomplished', () => {
    const raw = player('w', 2, { positions: { ST: 2, DC: 1 } });
    expect(matchesFilter(raw, 25, { ...NO_FILTER, group: 'fwd' })).toBe(true);
    expect(matchesFilter(raw, 25, { ...NO_FILTER, group: 'def' })).toBe(false);
  });
});
