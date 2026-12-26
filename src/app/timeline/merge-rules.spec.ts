import { PRESETS } from '../domain/registration';
import { mergeRules } from './merge-rules';

const [a, b] = PRESETS;
const own = { ...a, id: 'own-1', name: 'Own', preset: undefined };

describe('Registration rules changed in two tabs', () => {
  it('stores what was edited here and keeps the rest as the other tab left it', () => {
    const editedHere = { ...a, maxSquad: 30 };
    const editedThere = { ...b, maxSquad: 20 };
    expect(mergeRules([a, b], [editedHere, b], [a, editedThere])).toEqual([
      editedHere,
      editedThere,
    ]);
  });

  it('keeps sets added on either side, and drops those removed on either side', () => {
    const mine = { ...own, id: 'own-2' };
    expect(mergeRules([a, b], [a, b, mine], [a, b, own])).toEqual([a, b, mine, own]);
    expect(mergeRules([a, own], [a], [a, own])).toEqual([a]);
    expect(mergeRules([a, own], [a, own], [a])).toEqual([a]);
  });
});
