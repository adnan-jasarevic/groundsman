import { Player } from './models';
import { movedOn } from './new-season';

const player: Player = {
  id: 'a',
  name: 'Marek Sild',
  age: 20,
  nationality: 'EST',
  positions: { MC: 4 },
  ability: 3,
  potential: 4,
};

describe('movedOn', () => {
  it('leaves everything alone in the same season', () => {
    const away: Player = { ...player, transferStatus: 'loaned-out' };
    expect(movedOn(away, 0)).toBe(away);
  });

  it('ages by the seasons that passed, and leaves ability alone', () => {
    expect(movedOn(player, 2)).toEqual({ ...player, age: 22 });
  });

  it('ends what only holds for a season, and keeps a listing', () => {
    for (const status of ['loaned-out', 'leaving', 'new-signing'] as const)
      expect(movedOn({ ...player, transferStatus: status }, 1).transferStatus).toBeUndefined();
    for (const status of ['transfer-listed', 'loan-listed'] as const)
      expect(movedOn({ ...player, transferStatus: status }, 1).transferStatus).toBe(status);
  });

  it("moves FM's values behind hand edits along, and forgets edits that no longer differ", () => {
    const edited: Player = {
      ...player,
      transferStatus: 'loaned-out',
      fm: { age: 19, transferStatus: null },
    };
    expect(movedOn(edited, 1)).toEqual({ ...player, age: 21, fm: { age: 20 } });
    const cleared: Player = { ...player, fm: { transferStatus: 'leaving' } };
    expect(movedOn(cleared, 1)).toEqual({ ...player, age: 21 });
    const listed: Player = {
      ...player,
      transferStatus: 'loan-listed',
      fm: { transferStatus: 'loaned-out' },
    };
    expect(movedOn(listed, 1).fm).toEqual({ transferStatus: null });
  });
});
