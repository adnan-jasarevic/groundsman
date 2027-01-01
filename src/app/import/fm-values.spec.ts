import { POSITION_LABEL, PositionCode } from '../domain/models';
import {
  guessDateOrder,
  isBlank,
  isUnknown,
  parseAge,
  parseDate,
  parsePositions,
  parseStars,
} from './fm-values';

describe('parsePositions', () => {
  const ALL = Object.keys(POSITION_LABEL) as PositionCode[];

  it.each(ALL)('reads %s on its own', (code) => {
    expect(parsePositions(POSITION_LABEL[code])).toEqual({ codes: [code], unread: [] });
  });

  it.each([
    ['ST (C) Target Forward', ['ST']],
    ['GK No-Nonsense Goalkeeper', ['GK']],
    ['D (C), DM Ball-Playing Centre-Back', ['DC', 'DM']],
    ['M/AM (L), ST (C) Inside Winger', ['ML', 'AML', 'ST']],
  ])('leaves out the role after the positions in %s', (value, codes) => {
    expect(parsePositions(value)).toEqual({ codes, unread: [] });
  });

  it('still says what it cannot read when a role follows', () => {
    expect(parsePositions('SW (C), DM Half Back')).toEqual({ codes: ['DM'], unread: ['SW (C)'] });
  });

  it('reads every position in one string', () => {
    const { codes, unread } = parsePositions('GK, D/WB (RL), D (C), DM, M/AM (RLC), ST (C)');
    expect([...codes].sort()).toEqual([...ALL].sort());
    expect(unread).toEqual([]);
  });

  it.each([
    ['D (RLC)', ['DR', 'DL', 'DC']],
    ['D/WB/AM (R)', ['DR', 'WBR', 'AMR']],
    ['WB/M (L)', ['WBL', 'ML']],
    ['D (RL), WB (RL), DM', ['DR', 'DL', 'WBR', 'WBL', 'DM']],
    ['M/AM (RLC)', ['MR', 'ML', 'MC', 'AMR', 'AML', 'AMC']],
    ['AM (RLC), ST (C)', ['AMR', 'AML', 'AMC', 'ST']],
    ['DM, M (C)', ['DM', 'MC']],
    ['ST', ['ST']],
    ['d (c)', ['DC']],
  ])('reads %s', (value, expected) => {
    expect(parsePositions(value)).toEqual({ codes: expected, unread: [] });
  });

  it.each([
    ['SW, D (C)', ['DC'], ['SW']],
    ['WB (RC)', ['WBR'], ['WB (C)']],
    ['D/WB/XX (L)', ['DL', 'WBL'], ['XX (L)']],
    ['D, DM', ['DM'], ['D']],
    ['Striker', [], ['Striker']],
    ['', [], []],
  ])('keeps what it can read from %j', (value, codes, unread) => {
    expect(parsePositions(value)).toEqual({ codes, unread });
  });
});

describe('parseStars', () => {
  it('reads single values and ranges', () => {
    expect(parseStars('3.5')).toEqual({ min: 3.5, max: 3.5 });
    expect(parseStars('2.0-3.0')).toEqual({ min: 2, max: 3 });
    expect(parseStars('2,5')).toEqual({ min: 2.5, max: 2.5 });
  });

  // The last one is gold and silver stars: what the silver ones say isn't known.
  it.each(['0', '5.5', '3.2', '4.0-3.0', 'six', '3,5 (0,5)'])('rejects %j', (value) => {
    expect(parseStars(value)).toBeNull();
  });
});

describe('parseAge', () => {
  it.each([
    ['27', 27],
    ['16.9.1992 (31 years old)', 31],
    ['1/4/2008 (19 years old)', 19],
    ['1/4/2008', null],
    ['1/4/2008 (99 years old)', null],
    ['9', null],
    ['unknown', null],
  ])('reads %j as %j', (value, age) => {
    expect(parseAge(value)).toBe(age);
  });
});

describe('missing values', () => {
  it('tells "there is none" from "not known"', () => {
    expect(['', ' - ', undefined].map(isBlank)).toEqual([true, true, true]);
    expect(['Unknown', 'n/a', 'N/A '].map(isUnknown)).toEqual([true, true, true]);
    expect(['Unknown', 'N/A'].some(isBlank)).toBe(false);
    expect(['', '-', undefined, 'Unknown Soldier'].some(isUnknown)).toBe(false);
  });
});

describe('dates', () => {
  it('reads day-first dates and rejects dates that do not exist', () => {
    expect(parseDate('30/11/2048', 'dmy')).toBe('2048-11-30');
    expect(parseDate('1.7.2050', 'dmy')).toBe('2050-07-01');
    expect(parseDate('31/02/2049', 'dmy')).toBeNull();
    expect(parseDate('Nov 2049', 'dmy')).toBeNull();
  });

  it('assumes day first unless only month first fits', () => {
    expect(guessDateOrder(['01/06/2049', '05/07/2050'])).toBe('dmy');
    expect(guessDateOrder(['30/11/2049'])).toBe('dmy');
    expect(guessDateOrder(['11/30/2049'])).toBe('mdy');
  });
});
