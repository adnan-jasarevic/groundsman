import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { Player, SaveFile } from './models';
import { movedOn, nextSeason, turnLines } from './new-season';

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

describe('nextSeason', () => {
  const named = (name: string, over: Partial<Player> = {}): Player => ({
    ...player,
    id: name,
    name,
    added: true,
    ...over,
  });
  const save = (style: SaveFile['seasonStyle'], players: Player[]): SaveFile => ({
    ...FICTIONAL_SAVE,
    seasonStyle: style,
    currentSeason: 2026,
    players,
    shortlist: [{ ...player, id: 't', name: 'Wanted', target: true, age: 17 }],
  });

  it('follows the rules of an import, and says so in the same words', () => {
    const before = save('split', [
      named('Stays'),
      named('Away', { transferStatus: 'loaned-out' }),
      named('Sold', { transferStatus: 'leaving' }),
      named('Signed', { transferStatus: 'new-signing' }),
      named('Listed', { transferStatus: 'transfer-listed' }),
      named('For loan', { transferStatus: 'loan-listed' }),
    ]);
    const next = nextSeason(before);
    expect(next.save).toMatchObject({ id: before.id, currentSeason: 2027 });
    expect(next.save.players.map((p) => [p.name, p.age, p.transferStatus])).toEqual([
      ['Stays', 21, undefined],
      ['Away', 21, undefined],
      ['Signed', 21, undefined],
      ['Listed', 21, 'transfer-listed'],
      ['For loan', 21, 'loan-listed'],
    ]);
    expect(next.save.shortlist[0].age).toBe(18);
    expect(next.listed.map((p) => p.name)).toEqual(['Listed']);
    expect(turnLines(next.turn, ['player', 'players'])).toEqual([
      { text: 'A year older: 5 players and 1 shortlist target.', names: '' },
      { text: 'Back from last season’s loan: ', names: 'Away' },
      { text: 'Marked as leaving, so they go: ', names: 'Sold' },
      { text: 'No longer a new signing: ', names: 'Signed' },
    ]);
  });

  it('ages youth players and ends their contracts like anyone else, in the team they are in', () => {
    const next = nextSeason(
      save('split', [
        named('Prospect', { team: 'u21', age: 18, contractExpires: '2027-06-30' }),
        named('Reserve', { team: 'b', transferStatus: 'loaned-out' }),
        named('Released', { team: 'u18', transferStatus: 'leaving' }),
      ]),
    );
    expect(next.save.players.map((p) => [p.name, p.age, p.team])).toEqual([
      ['Prospect', 19, 'u21'],
      ['Reserve', 21, 'b'],
    ]);
    expect(next.expired.map((p) => p.name)).toEqual(['Prospect']);
    expect(next.turn.gone.map((p) => p.name)).toEqual(['Released']);
  });

  it('keeps players whose contract is over, and names them, in both kinds of season', () => {
    const ends = (date: string) => named(date, { contractExpires: date });
    const squad = ['2026-11-30', '2027-06-30', '2027-11-30'].map(ends);
    const split = nextSeason(save('split', squad));
    expect(split.expired.map((p) => p.name)).toEqual(['2026-11-30', '2027-06-30']);
    expect(split.save.players).toHaveLength(3);
    const calendar = nextSeason(save('calendar', squad));
    expect(calendar.expired.map((p) => p.name)).toEqual(['2026-11-30']);
  });
});
