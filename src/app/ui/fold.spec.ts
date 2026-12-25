import { fold } from './fold';

describe('fold', () => {
  it('finds names by their plain letters, also where the letter is not just an accent', () => {
    expect(fold('Šeško')).toBe('sesko');
    expect(fold('Ødegaard')).toBe('odegaard');
    expect(fold('Łukasz Đorđević')).toBe('lukasz dordevic');
    expect(fold('Guðmundsson Æbelø Groß')).toBe('gudmundsson aebelo gross');
  });
});
