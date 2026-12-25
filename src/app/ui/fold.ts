/** Letters that don't come apart into a plain letter and an accent. */
const LETTERS: Record<string, string> = {
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ı: 'i',
  æ: 'ae',
  œ: 'oe',
  ß: 'ss',
};

/** Folds accents for searching, so "sesko" finds "Šeško" and "odegaard" finds "Ødegaard". */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[øłđðþıæœß]/g, (letter) => LETTERS[letter]);
}
