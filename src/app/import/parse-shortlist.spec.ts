import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import {
  FICTIONAL_HEADERS,
  FICTIONAL_ROWS,
  FM24_HEADERS,
  FM24_ROWS,
  SHORTLIST_HEADERS,
  SHORTLIST_ROWS,
  toFmCsv,
  toFmHtml,
  toFmText,
} from '../../testing/fm-exports';
import { looksLikeShortlist, parseShortlist } from './parse-shortlist';
import { parseSquad } from './parse-squad';

/** A CSV with Name, Position and Age filled in for rows that don't give them. */
function file(headers: string[], ...rows: Record<string, string>[]): string {
  const all = [...new Set(['Name', 'Position', 'Age', ...headers])];
  return toFmCsv(
    all,
    rows.map((row, i) => {
      const cells: Record<string, string> = {
        Name: `Player ${'ABCDEFGHIJKLMNOP'[i]}`,
        Position: 'ST (C)',
        Age: '22',
        ...row,
      };
      return all.map((h) => cells[h] ?? '');
    }),
  );
}
const clubs = (...names: string[]) => file(['Club'], ...names.map((Club) => ({ Club })));
const only = (text: string) => parseShortlist(text).players[0];

describe('parseShortlist', () => {
  it.each([
    ['web page', toFmHtml],
    ['text', toFmText],
    ['CSV', toFmCsv],
  ])('reads club, price and wage from a %s, as FM prints them', (_, print) => {
    const { players, lacks, scouted } = parseShortlist(print(SHORTLIST_HEADERS, SHORTLIST_ROWS));
    expect(
      players.map((p) => [p.name, p.club, p.askingPrice, p.wage, p.contractExpires, p.freeAgent]),
    ).toEqual([
      ['Noel Ferris', 'Harbour City', '€3M - €4.2M', '1,700 € p/a', '2028-06-30', undefined],
      ['Tobias Wennberg', 'Dunmore Rovers', '€9M', '€18K p/w', '2029-06-30', undefined],
      ['Marek Dvorsky', undefined, '€0', undefined, undefined, true],
      ['Anselm Quarry', 'Millbrook United', 'Not for Sale', undefined, '2027-06-30', undefined],
    ]);
    expect(players[1]).toMatchObject({ age: 21, ability: { min: 2.5, max: 3.5 } });
    expect(lacks).toEqual([]);
    expect(scouted).toBe(true);
  });

  it('reads an FM27 shortlist, with the best role after the positions', () => {
    const headers = ['Recommendation', "Player's Interest", 'Position', 'Club', 'Age', 'Name'];
    const text = toFmCsv(headers, [
      ['A Excellent', 'Interested', 'GK Goalkeeper', 'Harbour City', '19', 'Marek Dvorsky'],
      ['B+ Superb', 'Unsure', 'D (RC) Wing-Back', 'Kestrel Vale', '20', 'Anselm Quarry'],
      ['A+ Priority', 'None', 'AM (L), ST (C) Free Role', 'Dunmore Rovers', '18', 'Noel Ferris'],
    ]);
    const { players, issues } = parseShortlist(text);
    expect(players.map((p) => [p.name, Object.keys(p.positions)])).toEqual([
      ['Marek Dvorsky', ['GK']],
      ['Anselm Quarry', ['DR', 'DC']],
      ['Noel Ferris', ['AML', 'ST']],
    ]);
    expect(issues).toEqual([]);
  });

  it('takes the best price each row has', () => {
    const headers = ['Value', 'Transfer Value', 'Max AP', 'Min AP', 'Asking Price'];
    const all = { Value: '1', 'Transfer Value': '2', 'Max AP': '9', 'Min AP': '3' };
    const text = file(
      headers,
      { ...all, 'Asking Price': '4' },
      { ...all, 'Asking Price': '-' },
      { ...all, 'Min AP': 'N/A' },
      { Value: '1', 'Transfer Value': 'Unknown', 'Max AP': '9' },
      { 'Max AP': '9' },
    );
    expect(parseShortlist(text).players.map((p) => p.askingPrice)).toEqual([
      '4',
      '3',
      '2',
      '1',
      undefined,
    ]);
    expect(only(file(['Salary'], { Salary: '£50,000 p/w' })).wage).toBe('£50,000 p/w');
  });

  it("doesn't take a blank club for a free agent unless FM says so", () => {
    expect(only(file(['Club', 'Inf'], { Club: '-', Inf: 'Wnt' }))).not.toHaveProperty('freeAgent');
    expect(only(file(['Club', 'Inf'], { Club: 'Kestrel Vale', Inf: 'FrA' }))).not.toHaveProperty(
      'freeAgent',
    );
  });

  it('drops the division from a club only when it is clearly one', () => {
    const withColumn = file(
      ['Club', 'Division'],
      { Club: 'Kestrel Vale - Second Division', Division: 'Second Division' },
      { Club: 'Union - Vossem', Division: 'First Division' },
    );
    expect(parseShortlist(withColumn).players.map((p) => p.club)).toEqual([
      'Kestrel Vale',
      'Union - Vossem',
    ]);
    const names = (...list: string[]) => parseShortlist(clubs(...list)).players.map((p) => p.club);
    expect(names('A - One', 'B - Two - South', 'C - One', '-')).toEqual(['A', 'B', 'C', undefined]);
    expect(names('A - One', 'B - Two', 'C')).toEqual(['A - One', 'B - Two', 'C']);
    expect(names('A - One')).toEqual(['A - One']);
  });

  it('drops the nationality from names only when they all have one', () => {
    const names = (...list: string[]) =>
      parseShortlist(file([], ...list.map((Name) => ({ Name })))).players.map((p) => p.name);
    expect(names('Bo Ek - Swedish', 'Al Ny-Berg - Northern Irish', 'Cy Fox - Welsh')).toEqual([
      'Bo Ek',
      'Al Ny-Berg',
      'Cy Fox',
    ]);
    expect(names('Bo Ek - Swedish', 'Al Ny-Berg', 'Cy Fox')).toEqual([
      'Bo Ek - Swedish',
      'Al Ny-Berg',
      'Cy Fox',
    ]);
    expect(names('Bo Ek - Pick Player')).toEqual(['Bo Ek']);
  });

  it("skips players FM doesn't name", () => {
    const { players, issues } = parseShortlist(file([], { Name: '- -' }, { Name: 'Bo Ek' }));
    expect(players.map((p) => p.name)).toEqual(['Bo Ek']);
    expect(issues).toEqual([expect.objectContaining({ row: 1, column: 'name', skipped: true })]);
  });

  it('takes the first contract date when there are two', () => {
    const text = 'Name,Position,Age,Expires,Expires\nBo Ek,GK,20,30/6/2029,30/6/2027';
    expect(only(text).contractExpires).toBe('2029-06-30');
  });

  it('names the useful columns a view lacks, and says nothing of ones only a squad needs', () => {
    const { lacks, issues } = parseShortlist(
      file(['Transfer Status', 'Home-Grown Status'], {
        'Transfer Status': '???',
        'Home-Grown Status': '???',
      }),
    );
    expect(lacks).toEqual([
      'Best Pos',
      'Nation',
      'Ability',
      'Potential',
      'Expires',
      'Club',
      'Asking Price or Transfer Value',
      'Wage',
    ]);
    expect(issues).toEqual([]);
  });

  it("leaves a squad's rows as they were", () => {
    const { players } = parseSquad(toFmHtml(SHORTLIST_HEADERS, SHORTLIST_ROWS));
    for (const key of ['club', 'askingPrice', 'wage', 'freeAgent']) {
      expect(players[0]).not.toHaveProperty(key);
    }
  });
});

describe('looksLikeShortlist', () => {
  const guess = (text: string, save = mine) => looksLikeShortlist(parseShortlist(text), save);
  const mine: typeof FICTIONAL_SAVE | null = { ...FICTIONAL_SAVE, club: 'Harju Athletic' };
  const times = (n: number, name: string) => Array<string>(n).fill(name);

  it('takes a file with a scouting column or many clubs for a shortlist', () => {
    expect(guess(toFmCsv(SHORTLIST_HEADERS, SHORTLIST_ROWS))).toBe(true);
    expect(guess(file(['Recommendation'], {}))).toBe(true);
    expect(guess(clubs('A', 'B', 'C', 'D'))).toBe(true);
    expect(guess(clubs('A', 'B', 'C', 'D'), null)).toBe(true);
  });

  it('takes anything less clear for a squad', () => {
    expect(guess(toFmCsv(FICTIONAL_HEADERS, FICTIONAL_ROWS))).toBe(false);
    expect(guess(toFmCsv(FM24_HEADERS, FM24_ROWS))).toBe(false);
    // Loanees, and a view that only fills in the club for them.
    expect(guess(clubs(...times(9, 'A'), 'B', 'C', 'D'), null)).toBe(false);
    expect(guess(clubs(...times(9, '-'), 'B', 'C', 'D'), null)).toBe(false);
    expect(guess(clubs('A', 'B'), null)).toBe(false);
  });

  it("counts the user's own players out on loan as theirs", () => {
    const out = (Club: string) => ({ Club, 'On Loan From': 'A' });
    const squad = [{ Club: 'A' }, { Club: 'A' }, out('B'), out('C'), out('D')];
    expect(guess(file(['Club', 'On Loan From'], ...squad), null)).toBe(false);
  });

  it("knows the user's own squad by its club or its players", () => {
    const many = ['B', 'C', 'D', 'E'];
    expect(guess(clubs('Harju Athletic', 'harju athletic', ...many))).toBe(false);
    const own = FICTIONAL_SAVE.players
      .slice(0, 2)
      .map((p) => ({ Name: p.name, Club: 'X', Rec: '-' }));
    const text = file(['Club', 'Rec'], ...own, ...many.map((Club) => ({ Club })));
    expect(guess(text)).toBe(false);
    expect(guess(text, null)).toBe(true);
  });
});
