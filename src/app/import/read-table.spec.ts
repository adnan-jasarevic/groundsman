import { readTable } from './read-table';

describe('quotes in CSV exports', () => {
  const rows = (csv: string) => readTable(csv).rows;

  it('reads quoted values with separators, line breaks and doubled quotes inside', () => {
    const csv = [
      'Player,"Position, listed",Note',
      '"Paz, Juan","D (C), DM","said ""soon"""',
      'Bo Öst, "ST" ,"two\r\nlines, one cell"',
      '"","GK",""""',
    ].join('\r\n');
    expect(readTable(csv).headers).toEqual(['Player', 'Position, listed', 'Note']);
    expect(rows(csv)).toEqual([
      ['Paz, Juan', 'D (C), DM', 'said "soon"'],
      ['Bo Öst', 'ST', 'two lines, one cell'],
      ['', 'GK', '"'],
    ]);
  });

  it('leaves a quote inside a value alone', () => {
    for (const sep of [',', ';', '\t']) {
      const csv = [
        ['Player', 'Height', 'Age'],
        ['Al Bo', `6'1"`, '20'],
        ['Juan "Chico" Paz', `5'9"`, '21'],
        ['Cy Do', `5'10"`, '22'],
      ];
      expect(rows(csv.map((r) => r.join(sep)).join('\n')), sep).toEqual(csv.slice(1));
    }
  });

  it('keeps a quote that opens a cell and never closes from taking other rows along', () => {
    const head = 'Player,Age,Height\n';
    // Nothing closes it.
    expect(rows(`${head}"Al Bo,20,180\nCy Do,21,181\n`)).toEqual([
      ['"Al Bo', '20', '180'],
      ['Cy Do', '21', '181'],
    ]);
    // A later quote seems to close it: in the middle of a value, at the end of one, or at the next name.
    for (const next of [`Cy "Doc" Do,21,181`, `Cy Do,21,6'1"`, `"Cy Do,21,181`]) {
      const read = rows(`${head}"Al Bo,20,180\n${next}\nEd Fo,22,182`);
      expect(read, next).toEqual([
        ['"Al Bo', '20', '180'],
        next.split(','),
        ['Ed Fo', '22', '182'],
      ]);
    }
    // Values quoted within their line still count after that.
    expect(rows(`${head}"Al Bo,20,180\n"Do, Cy",21,181`)[1]).toEqual(['Do, Cy', '21', '181']);
  });

  it('stays quick when every row has an open quote', () => {
    const csv = 'Player,Age\n' + '"x"",20\n'.repeat(20_000);
    expect(rows(csv).length).toBe(20_000);
  });

  it('writes accents in one form, however the export stores them', () => {
    expect(rows(`Player,Age\n${'Vähälä'.normalize('NFD')},20`)[0][0]).toBe('Vähälä');
  });
});
