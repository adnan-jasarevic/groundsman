import { FICTIONAL_HEADERS, FICTIONAL_ROWS, toFmCsv, toFmHtml } from '../../testing/fm-exports';
import { decodeExport } from './decode-export';
import { parseSquad } from './parse-squad';

const utf8 = (text: string) => new TextEncoder().encode(text);

/** Text in a single-byte Windows character set. */
function windows(text: string, set: 'windows-1250' | 'windows-1252'): Uint8Array {
  const decoder = new TextDecoder(set);
  const byteOf = new Map(
    Array.from({ length: 256 }, (_, b) => [decoder.decode(new Uint8Array([b])), b]),
  );
  return new Uint8Array(
    [...text].map((ch) => {
      if (!byteOf.has(ch)) throw new Error(`${ch} is not in ${set}`);
      return byteOf.get(ch)!;
    }),
  );
}

function utf16(text: string, bigEndian: boolean): Uint8Array {
  const bytes = new Uint8Array(text.length * 2);
  const view = new DataView(bytes.buffer);
  [...Array(text.length).keys()].forEach((i) =>
    view.setUint16(i * 2, text.charCodeAt(i), !bigEndian),
  );
  return bytes;
}

describe('decodeExport', () => {
  const csv = toFmCsv(FICTIONAL_HEADERS, FICTIONAL_ROWS);
  const plain = csv.slice(1);
  const names = FICTIONAL_ROWS.map((r) => r[2]);
  const read = (bytes: Uint8Array) => parseSquad(decodeExport(bytes).text).players;

  it('reads UTF-8 with and without a byte order mark as it is', () => {
    expect(decodeExport(utf8(plain))).toEqual({ text: plain, guessed: false });
    expect(decodeExport(utf8(csv))).toEqual({ text: plain, guessed: false });
    expect(decodeExport(new Uint8Array())).toEqual({ text: '', guessed: false });
  });

  it('reads UTF-16 in either byte order, with or without the mark', () => {
    for (const bigEndian of [false, true]) {
      expect(decodeExport(utf16(csv, bigEndian))).toEqual({ text: plain, guessed: false });
      expect(decodeExport(utf16(plain, bigEndian))).toEqual({ text: plain, guessed: false });
    }
  });

  it('reads Western European Windows text, and says it had to guess', () => {
    const bytes = windows(plain, 'windows-1252');
    expect(decodeExport(bytes).guessed).toBe(true);
    expect(read(bytes).map((p) => p.name)).toEqual(names);
  });

  it('reads Central European Windows text where a letter gives it away', () => {
    for (const name of ['Łukasz Žbik', 'Michał Dąb', 'Marián Kováľ', 'Jiří Šťastný']) {
      const bytes = windows(`Player,Position,Age,Wage\n${name},GK,20,€9K p/w`, 'windows-1250');
      expect(read(bytes)[0].name, name).toBe(name);
    }
    // Money and shirt numbers have the same symbols, but not inside a word.
    const western = windows('Nº,Player,Position,Age,Wage\n1º,Åke Bø,GK,20,£9K', 'windows-1252');
    expect(read(western)[0].name).toBe('Åke Bø');
  });

  it('follows the character set a web page declares', () => {
    const html = toFmHtml(['Player', 'Position', 'Age'], [['Luka Kovač', 'GK', '20']]);
    const page = html.replace('<head>', '<head><meta charset="windows-1250">');
    const decoded = decodeExport(windows(page, 'windows-1250'));
    expect(decoded.guessed).toBe(false);
    expect(parseSquad(decoded.text).players[0].name).toBe('Luka Kovač');
    // A page that claims another set but is UTF-8 is read as the UTF-8 it is.
    expect(decodeExport(utf8(page))).toEqual({ text: page, guessed: false });
    const wrong = html.replace('<head>', '<head><meta charset="nonsense">');
    expect(decodeExport(windows(wrong, 'windows-1250')).guessed).toBe(true);
  });

  it('keeps the other names of a UTF-8 file with a broken letter', () => {
    const bytes = utf8('Joonas Vähälä, Patrik Lindgård, Bo Öst');
    const broken = bytes.slice(0, -2).filter((b, i) => i !== bytes.indexOf(0xc3) + 1);
    const decoded = decodeExport(broken);
    expect(decoded.text).toContain('Patrik Lindgård');
    expect(decoded.guessed).toBe(true);
  });
});
