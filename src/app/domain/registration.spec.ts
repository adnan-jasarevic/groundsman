import { Homegrown, Player, RuleSet } from './models';
import { checkRegistration, defaultRules, gapText, isEdited, PRESETS } from './registration';

let n = 0;
const player = (age: number, homegrown?: Homegrown, contractExpires = '2030-06-30'): Player => ({
  id: `p${++n}`,
  name: `Player ${n}`,
  age,
  nationality: 'ENG',
  positions: { MC: 4 },
  ability: 3,
  potential: 3,
  contractExpires,
  ...(homegrown ? { homegrown } : {}),
});
const many = (count: number, age: number, homegrown?: Homegrown) =>
  Array.from({ length: count }, () => player(age, homegrown));

const PL = PRESETS[0];
const UEFA = PRESETS[1];
const check = (rule: RuleSet, players: Player[], season = 2026) =>
  checkRegistration(rule, players, 2026, season, 'split');

describe('registration, Premier League preset', () => {
  it('passes 17 not homegrown and 8 homegrown', () => {
    const c = check(PL, [...many(17, 25), ...many(8, 25, 'nation')]);
    expect(c.ok).toBe(true);
    expect(c.places).toBe(25);
    expect(c.over).toBe(0);
  });

  it('fails one over the 17 who are not homegrown, and says so', () => {
    const c = check(PL, [...many(18, 25), ...many(3, 25, 'club')]);
    expect(c.ok).toBe(false);
    expect(c.over).toBe(1);
    expect(c.emptyPlaces).toBe(5);
    expect(c.places).toBe(20);
    expect(gapText(c)).toBe('1 too many not homegrown');
  });

  it('lets under-21s off whatever their status', () => {
    const c = check(PL, [...many(17, 25), ...many(6, 21), ...many(2, 18, 'club')]);
    expect(c.free.length).toBe(8);
    expect(c.counted.length).toBe(17);
    expect(c.ok).toBe(true);
  });

  it('counts players a year older each season, and drops expired contracts', () => {
    const squad = [...many(17, 25), player(21), player(30, undefined, '2027-06-30')];
    expect(check(PL, squad, 2026).counted.length).toBe(18);
    const next = check(PL, squad, 2027);
    expect(next.counted.length).toBe(18);
    expect(next.free.length).toBe(0);
    expect(next.over).toBe(1);
  });

  it('caps homegrown players at the whole squad', () => {
    const c = check(PL, many(27, 25, 'nation'));
    expect(c.over).toBe(2);
    expect(gapText(c)).toBe('2 too many players');
  });

  it('leaves shortlist targets out', () => {
    const c = check(PL, [...many(17, 25), { ...player(25), target: true }]);
    expect(c.counted.length).toBe(17);
  });
});

describe('registration and the other teams', () => {
  it('counts only the first team, at any age', () => {
    const others = [player(30), player(19)].map((p) => ({ ...p, team: 'b' as const }));
    const result = check(PL, [...many(3, 25), ...others]);
    expect([result.counted.length, result.free.length]).toEqual([3, 0]);
  });
});

describe('registration, UEFA preset', () => {
  it('needs club-trained players for four of the homegrown places', () => {
    const c = check(UEFA, [...many(17, 25), ...many(8, 25, 'nation')]);
    expect(c.places).toBe(21);
    expect(c.emptyPlaces).toBe(4);
    expect(c.over).toBe(4);
    expect(c.ok).toBe(false);
  });

  it('fills club places with club-trained players and the rest with anyone homegrown', () => {
    const c = check(UEFA, [...many(17, 25), ...many(5, 25, 'club'), ...many(3, 25, 'nation')]);
    expect(c.places).toBe(25);
    expect(c.ok).toBe(true);
  });

  it('only lets club-trained young players off (List B)', () => {
    const c = check(UEFA, [player(19, 'club'), player(19, 'nation'), player(19)]);
    expect(c.free.length).toBe(1);
    expect(c.counted.length).toBe(2);
  });
});

describe('registration and transfer status', () => {
  it('leaves loaned-out players out this season and counts them when back', () => {
    const away = { ...player(25), transferStatus: 'loaned-out' as const };
    const squad = [...many(17, 25), away];
    expect(check(PL, squad).notHomegrown).toBe(17);
    expect(check(PL, squad, 2027).notHomegrown).toBe(18);
  });

  it('drops transfer-listed players from next season', () => {
    const listed = { ...player(25), transferStatus: 'transfer-listed' as const };
    const squad = [...many(17, 25), listed];
    expect(check(PL, squad).notHomegrown).toBe(18);
    expect(check(PL, squad, 2027).notHomegrown).toBe(17);
  });
});

describe('rule sets', () => {
  it('start switched off, as unedited presets', () => {
    const rules = defaultRules();
    expect(rules.every((r) => !r.on)).toBe(true);
    expect(rules.some(isEdited)).toBe(false);
    expect(isEdited({ ...rules[0], maxSquad: 30 })).toBe(true);
  });

  it('treats a free age of 0 as nobody free', () => {
    const c = check({ ...PL, freeAge: 0 }, many(3, 17));
    expect(c.free.length).toBe(0);
  });
});
