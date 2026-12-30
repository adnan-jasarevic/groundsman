import {
  FICTIONAL_HEADERS,
  FICTIONAL_ROWS,
  FM24_HEADERS,
  FM24_ROWS,
  FM26_HEADERS,
  FM26_ROWS,
  toFmCsv,
  toFmHtml,
  toFmText,
} from '../../testing/fm-exports';
import { ImportError, parseHomegrown, parseSquad, parseTransferStatus } from './parse-squad';

const pick = (columns: string[]) => {
  const at = columns.map((c) => FICTIONAL_HEADERS.indexOf(c));
  return { headers: columns, rows: FICTIONAL_ROWS.map((r) => at.map((i) => r[i])) };
};

describe('parseSquad', () => {
  const formats = [
    ['web page', 'html', toFmHtml(FICTIONAL_HEADERS, FICTIONAL_ROWS)],
    ['text file', 'text', toFmText(FICTIONAL_HEADERS, FICTIONAL_ROWS)],
    ['CSV', 'csv', toFmCsv(FICTIONAL_HEADERS, FICTIONAL_ROWS)],
    ['CSV with semicolons', 'csv', toFmCsv(FICTIONAL_HEADERS, FICTIONAL_ROWS, ';')],
  ] as const;

  for (const [label, format, input] of formats) {
    it(`reads every player from a ${label} export`, () => {
      const result = parseSquad(input);
      expect(result.format).toBe(format);
      expect(result.players.length).toBe(FICTIONAL_ROWS.length);
      expect(result.issues).toEqual([]);
      expect(result.missing).toEqual(['homegrown', 'transferStatus']);
      expect(result.players[3]).toEqual({
        name: 'Moussa Kanté-Rey',
        age: 25,
        positions: { DC: 4, DM: 3 },
        nationality: 'SEN',
        ability: { min: 4, max: 4 },
        potential: { min: 4.5, max: 4.5 },
        contractExpires: '2051-11-30',
        squadStatus: 'Star Player',
        info: 'Wtg',
      });
    });
  }

  it('gives the same result for all three formats', () => {
    const [html, text, csv] = formats.slice(0, 3).map(([, , input]) => parseSquad(input).players);
    expect(text).toEqual(html);
    expect(csv).toEqual(html);
  });

  describe('with headers that are not above their own values', () => {
    // An unnamed column, as some FM exports have: first in the rows, last in the headers.
    const rows = FICTIONAL_ROWS.map((r) => ['', ...r]);
    const reversed = [...FICTIONAL_HEADERS].reverse();
    const expected = parseSquad(toFmCsv(FICTIONAL_HEADERS, FICTIONAL_ROWS)).players;

    const arrangements: [string, string[], string[][]][] = [
      ['reversed, with an unnamed column', [...reversed, ''], rows],
      ['reversed', reversed, FICTIONAL_ROWS],
      ['one column to the left', [...FICTIONAL_HEADERS, ''], rows],
      ['reversed and one column off', ['', ...reversed], rows],
    ];
    for (const [label, headers, body] of arrangements) {
      for (const [format, print] of [
        ['web page', toFmHtml],
        ['text file', toFmText],
        ['CSV', toFmCsv],
      ] as const) {
        it(`reads a ${format} whose headers are ${label}`, () => {
          const result = parseSquad(print(headers, body));
          expect(result.players).toEqual(expected);
          expect(result.issues).toEqual([]);
          expect(result.headersMoved).toBe(true);
        });
      }
    }

    it('reads an export that leaves the unnamed column out of its headers', () => {
      const result = parseSquad(toFmCsv(FICTIONAL_HEADERS, rows));
      expect(result.players).toEqual(expected);
      expect(result.headersMoved).toBe(true);
    });

    it('leaves headers that fit alone, even when some rows cannot be read', () => {
      const result = parseSquad('Player,Position,Age\nAri Example,ST,24\nBo Example,??,x\n');
      expect(result.headersMoved).toBe(false);
      expect(result.players.map((p) => p.name)).toEqual(['Ari Example']);
    });

    it('does not guess when no arrangement fits', () => {
      const shuffled = ['Age', 'Wage', 'Player', 'Nation', 'Expires', 'Position'];
      const { rows: body } = pick(['Player', 'Position', 'Nation', 'Age', 'Expires', 'Wage']);
      const result = parseSquad(toFmCsv(shuffled, body));
      expect(result.headersMoved).toBe(false);
      expect(result.players).toEqual([]);
    });
  });

  it('keeps potential ranges as recorded', () => {
    const { players } = parseSquad(toFmCsv(FICTIONAL_HEADERS, FICTIONAL_ROWS));
    expect(players.find((p) => p.name === 'Eino Paasivirta')!.potential).toEqual({
      min: 3.5,
      max: 4,
    });
  });

  it('marks Best Pos as Natural and the other listed positions as Accomplished', () => {
    const { players } = parseSquad(toFmCsv(FICTIONAL_HEADERS, FICTIONAL_ROWS));
    expect(players.find((p) => p.name === 'Joonas Vähälä')!.positions).toEqual({
      DR: 3,
      WBR: 4,
      AMR: 3,
    });
    expect(players.find((p) => p.name === 'Patrik Lindgård')!.positions).toEqual({
      DR: 3,
      DL: 4,
      DC: 3,
    });
  });

  it('works with a different column set in a different order', () => {
    const { headers, rows } = pick(['Age', 'Position', 'Player', 'Nation']);
    const result = parseSquad(toFmText(headers, rows));
    expect(result.players[0]).toEqual({
      name: 'Aleksi Rautio',
      age: 27,
      positions: { GK: 3 },
      nationality: 'FIN',
    });
    expect(result.missing).toEqual([
      'bestPosition',
      'ability',
      'potential',
      'contractExpires',
      'squadStatus',
      'info',
      'homegrown',
      'transferStatus',
    ]);
  });

  it('stops with a clear message when a required column is missing', () => {
    const { headers, rows } = pick(['Player', 'Nation', 'Expires']);
    expect(() => parseSquad(toFmCsv(headers, rows))).toThrow(
      new ImportError(
        'The export has no Position or Age columns. Add them to the view in FM and export again.',
      ),
    );
  });

  it('finds the separator when the file starts with an empty line', () => {
    const csv = '\r\n' + toFmCsv(FICTIONAL_HEADERS, FICTIONAL_ROWS, ';').slice(1);
    expect(parseSquad(csv).players.length).toBe(FICTIONAL_ROWS.length);
  });

  it('rejects empty input', () => {
    expect(() => parseSquad('  ')).toThrow(ImportError);
  });

  it('skips unreadable rows and blanks unreadable fields, reporting both', () => {
    const rows = FICTIONAL_ROWS.slice(0, 3).map((r) => [...r]);
    rows[0][7] = 'unknown'; // age
    rows[1][13] = '31/02/2049'; // expiry
    rows[2][9] = 'six'; // potential
    const result = parseSquad(toFmCsv(FICTIONAL_HEADERS, rows));

    expect(result.players.map((p) => p.name)).toEqual(['Joonas Vähälä', 'Patrik Lindgård']);
    expect(result.players[0].contractExpires).toBeUndefined();
    expect(result.players[1].potential).toBeUndefined();
    expect(result.issues.map((i) => [i.row, i.column, i.skipped])).toEqual([
      [1, 'age', true],
      [2, 'contractExpires', false],
      [3, 'potential', false],
    ]);
  });

  it('reads month-first dates when the dates can only be month first', () => {
    const { headers, rows } = pick(['Player', 'Position', 'Age', 'Expires']);
    const usDates = rows.map((r) => [r[0], r[1], r[2], '11/30/2049']);
    const result = parseSquad(toFmCsv(headers, usDates));
    expect(result.dateOrder).toBe('mdy');
    expect(result.players[0].contractExpires).toBe('2049-11-30');
  });

  it('flags players who share a name, since re-imports match by name', () => {
    const rows = [FICTIONAL_ROWS[5], [...FICTIONAL_ROWS[5]]];
    const result = parseSquad(toFmCsv(FICTIONAL_HEADERS, rows));
    expect(result.players.length).toBe(2);
    expect(result.issues).toEqual([
      expect.objectContaining({ player: 'Tiago', column: 'name', skipped: false }),
    ]);
  });

  it('keeps the readable positions when part of the position is unknown', () => {
    const rows = [[...FICTIONAL_ROWS[3]], [...FICTIONAL_ROWS[0]]];
    rows[0][3] = 'SW, D (C), DM';
    rows[1][3] = 'SW';
    const result = parseSquad(toFmCsv(FICTIONAL_HEADERS, rows));

    expect(result.players.map((p) => p.name)).toEqual(['Moussa Kanté-Rey']);
    expect(result.players[0].positions).toEqual({ DC: 4, DM: 3 });
    expect(result.issues.map((i) => [i.row, i.column, i.skipped, i.message])).toEqual([
      [1, 'position', false, 'Could not read SW. The other positions were kept.'],
      [2, 'position', true, 'Position could not be read.'],
    ]);
  });

  it('treats "-" as no value', () => {
    const rows = [[...FICTIONAL_ROWS[0]]];
    rows[0][9] = '-';
    rows[0][13] = '-';
    const [player] = parseSquad(toFmCsv(FICTIONAL_HEADERS, rows)).players;
    expect(player.potential).toBeUndefined();
    expect(player.contractExpires).toBeUndefined();
  });

  it("takes homegrown status from the Inf column's HGC and HGN flags only", () => {
    const { headers, rows } = pick(['Player', 'Position', 'Age', 'Inf']);
    rows[0][3] = 'HGC';
    const { players } = parseSquad(toFmCsv(headers, rows));
    expect(players[0].homegrown).toBe('club');
    expect(players.find((p) => p.name === 'Joonas Vähälä')!.homegrown).toBe('nation');
    // Any other flag says nothing either way.
    expect('homegrown' in players.find((p) => p.name === 'Moussa Kanté-Rey')!).toBe(false);
  });

  it('reads the Home-Grown Status column over the Inf column', () => {
    const { headers, rows } = pick(['Player', 'Position', 'Age', 'Inf']);
    const status = ['Trained at club (0-21)', '-', 'Trained in nation (15-21)', 'odd value'];
    const withStatus = rows.slice(0, 4).map((r, i) => [...r, status[i]]);
    const result = parseSquad(toFmCsv([...headers, 'Home-Grown Status'], withStatus));
    expect(result.players.map((p) => p.homegrown)).toEqual(['club', null, 'nation', undefined]);
    expect(result.issues).toEqual([
      expect.objectContaining({ row: 4, column: 'homegrown', skipped: false }),
    ]);
    expect(result.missing).not.toContain('homegrown');
  });

  it('reads the ways FM writes homegrown status', () => {
    expect(parseHomegrown('Trained at club and in nation (15-21)')).toBe('club');
    expect(parseHomegrown('Trained in Nation (15-21)')).toBe('nation');
    expect(parseHomegrown('')).toBeNull();
    expect(parseHomegrown('None')).toBeNull();
  });

  it('reads the ways FM writes transfer status', () => {
    expect(parseTransferStatus('Transfer Listed')).toBe('transfer-listed');
    expect(parseTransferStatus('Listed for Loan')).toBe('loan-listed');
    expect(parseTransferStatus('On Loan')).toBe('loaned-out');
    expect(parseTransferStatus('Agreed to leave')).toBe('leaving');
    expect(parseTransferStatus('Not for Sale')).toBeNull();
    expect(parseTransferStatus('Unavailable for Loan')).toBeNull();
    expect(parseTransferStatus('-')).toBeNull();
    expect(parseTransferStatus('Wobbly')).toBeUndefined();
  });

  it('reads transfer status from its column, or the Inf column when that is missing', () => {
    const csv =
      'Player,Position,Age,Transfer Status\nAri Example,ST,24,Transfer Listed\nBo Example,ST,22,-\n';
    const result = parseSquad(csv);
    expect(result.players.map((p) => p.transferStatus)).toEqual(['transfer-listed', null]);
    const inf = parseSquad(
      'Inf,Player,Position,Age\nLst,Ari Example,ST,24\nWnt,Bo Example,ST,22\n',
    );
    expect(inf.players.map((p) => p.transferStatus)).toEqual(['transfer-listed', undefined]);
  });
});

/** The view without some columns, given by their place. */
const without = (headers: string[], rows: string[][], ...at: number[]) => {
  const keep = (cells: string[]) => cells.filter((_, i) => !at.includes(i));
  return { headers: keep(headers), rows: rows.map(keep) };
};

describe('parseSquad with FM24 exports', () => {
  const expected = [
    {
      name: 'Oskar Brannvik',
      age: 29,
      positions: { GK: 4 },
      nationality: 'NOR',
      contractExpires: '2026-06-30',
      squadStatus: 'First-Choice Goalkeeper',
      info: 'Wnt',
    },
    {
      name: 'Teo Marlasca',
      age: 22,
      positions: { DR: 4, WBR: 3, DM: 3 },
      nationality: 'ESP',
      contractExpires: '2027-06-30',
      squadStatus: 'Regular Starter',
    },
    {
      name: 'Idris Okonta-Vale',
      age: 18,
      positions: { AMR: 3, AML: 3, ST: 4 },
      nationality: 'NGA',
      contractExpires: '2025-06-30',
      squadStatus: 'Hot Prospect',
      info: 'Inj',
    },
    {
      name: 'Rui Tavelas',
      age: 33,
      positions: { DM: 3, MC: 4 },
      nationality: 'POR',
      squadStatus: 'Squad Player',
    },
  ];

  for (const [label, print] of [
    ['web page', toFmHtml],
    ['text file', toFmText],
  ] as const) {
    it(`reads a ${label} with attributes, leaving empty stars out`, () => {
      const result = parseSquad(print(FM24_HEADERS, FM24_ROWS));
      expect(result.players).toEqual(expected);
      expect(result.issues).toEqual([]);
      expect(result.headersMoved).toBe(false);
      expect(result.found.position).toBe('Position');
      expect(result.found.squadStatus).toBe('Agreed Playing Time');
    });

    it(`lines up a ${label} with attributes whose headers are reversed`, () => {
      const result = parseSquad(print([...FM24_HEADERS].reverse(), FM24_ROWS));
      expect(result.players).toEqual(expected);
      expect(result.headersMoved).toBe(true);
    });
  }

  it('does not take attributes for a nationality or a position', () => {
    const noNation = without(FM24_HEADERS, FM24_ROWS, 10);
    const result = parseSquad(toFmHtml(noNation.headers, noNation.rows));
    expect(result.missing).toContain('nationality');
    expect(result.players.length).toBe(FM24_ROWS.length);
    expect(result.players.some((p) => 'nationality' in p)).toBe(false);

    const noPosition = without(FM24_HEADERS, FM24_ROWS, 9);
    expect(() => parseSquad(toFmHtml(noPosition.headers, noPosition.rows))).toThrow(
      'The export has no Position column.',
    );
  });

  it('still reads Pos and Nat when they are the position and the nationality', () => {
    const [player] = parseSquad('Name,Pos,Nat,Age\nAri Example,ST (C),FIN,24\n').players;
    expect(player.positions).toEqual({ ST: 3 });
    expect(player.nationality).toBe('FIN');
  });

  it('takes the age printed after a date of birth when there is no Age column', () => {
    for (const header of ['DoB', 'DOB']) {
      const { players, found } = parseSquad(
        `Name,Position,${header}\nAri Example,ST (C),16.9.1992 (31 years old)\n`,
      );
      expect(players.map((p) => p.age)).toEqual([31]);
      expect(found.age).toBe(header);
    }
  });

  it('prefers Age to a date of birth, unless Age is empty', () => {
    const csv = (age: string) =>
      `Name,Position,DoB,Age\nAri Example,ST (C),1/4/2008 (19 years old),${age}\n`;
    expect(parseSquad(csv('20')).players[0].age).toBe(20);
    expect(parseSquad(csv('')).players[0].age).toBe(19);
  });

  it('asks for the Age column when the date of birth comes without the age', () => {
    expect(() => parseSquad('Name,Position,DoB\nAri Example,ST (C),1/4/2008\n')).toThrow(
      new ImportError('The export has no Age column. Add it to the view in FM and export again.'),
    );
  });

  it('cleans names FM prints twice or with "Pick Player", and no others', () => {
    const names = [
      ['Ari Example - Pick Player', 'Ari Example'],
      ['Bo Example - Bo Example', 'Bo Example'],
      ['Cy Example-Example', 'Cy Example-Example'],
      ['Di Example - Finnish', 'Di Example - Finnish'],
      ['Ed Example - Ed Exampleson', 'Ed Example - Ed Exampleson'],
    ];
    const { players } = parseSquad(
      toFmHtml(
        ['Name', 'Position', 'Age'],
        names.map(([printed]) => [printed, 'ST (C)', '24']),
      ),
    );
    expect(players.map((p) => p.name)).toEqual(names.map(([, clean]) => clean));
  });

  it('prefers Playing Time to Agreed Playing Time, unless it is empty', () => {
    const csv = (status: string) =>
      `Name,Position,Age,Agreed Playing Time,Playing Time\nAri Example,ST (C),24,Squad Player,${status}\n`;
    expect(parseSquad(csv('Star Player')).players[0].squadStatus).toBe('Star Player');
    expect(parseSquad(csv('-')).players[0].squadStatus).toBe('Squad Player');
  });
});

describe('parseSquad with FM26 exports', () => {
  it('reads a CSV with semicolons, taking Unknown and N/A as no value', () => {
    const result = parseSquad(toFmCsv(FM26_HEADERS, FM26_ROWS, ';'));
    expect(result.issues).toEqual([]);
    expect(result.headersMoved).toBe(false);
    expect(result.players).toEqual([
      {
        name: 'Mikkel Storhave',
        age: 24,
        positions: { GK: 4 },
        nationality: 'Denmark',
        contractExpires: '2027-06-30',
      },
      {
        name: 'Anton Vestrup',
        age: 19,
        positions: { DC: 4, DM: 3 },
        nationality: 'Denmark',
        info: 'Wnt',
      },
      {
        name: 'Kojo Amensah',
        age: 21,
        positions: { AMR: 4, AML: 3 },
        nationality: 'Ghana',
        contractExpires: '2026-12-31',
        info: 'Loa',
      },
    ]);
  });

  it('does not read an unknown status as having none', () => {
    const csv = (status: string) =>
      `Player,Position,Age,Inf,Home-Grown Status,Transfer Status\nAri Example,ST (C),24,HGN,${status},${status}\n`;
    const { players, issues } = parseSquad(csv('Unknown'));
    expect(players[0].homegrown).toBe('nation');
    expect('transferStatus' in players[0]).toBe(false);
    expect(issues).toEqual([]);
    expect(parseSquad(csv('-')).players[0]).toMatchObject({
      homegrown: null,
      transferStatus: null,
    });
  });

  it('keeps a player called Unknown', () => {
    const { players } = parseSquad('Player,Position,Age\nUnknown,ST (C),24\n');
    expect(players.map((p) => p.name)).toEqual(['Unknown']);
  });

  it('leaves gold and silver stars unread', () => {
    const { players, issues } = parseSquad(
      'Player;Position;Age;Ability\nAri Example;ST (C);24;3,5 (0,5)\n',
    );
    expect(players[0].ability).toBeUndefined();
    expect(issues.map((i) => i.column)).toEqual(['ability']);
  });
});
