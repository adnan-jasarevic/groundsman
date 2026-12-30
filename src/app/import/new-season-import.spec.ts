import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { Player, SaveFile } from '../domain/models';
import { buildSave, ImportChoices, planImport } from './import-plan';
import { ImportedPlayer } from './parse-squad';

const player = (id: string, over: Partial<Player> = {}): Player => ({
  id,
  name: id,
  age: 20,
  nationality: 'EST',
  positions: { MC: 4 },
  ability: 3,
  potential: 4,
  ...over,
});
const row = (name: string, over: Partial<ImportedPlayer> = {}): ImportedPlayer => ({
  name,
  age: 20,
  positions: { MC: 4 },
  ...over,
});
const save = (players: Player[], shortlist: Player[] = []): SaveFile => ({
  ...FICTIONAL_SAVE,
  sample: undefined,
  currentSeason: 2048,
  players,
  shortlist,
});
const choose = (over: Partial<ImportChoices>): ImportChoices => ({
  useFm: new Set(),
  bringBack: new Set(),
  ...over,
});
const details = {
  name: 'Harju',
  club: 'Harju',
  game: 'FM27' as const,
  seasonStyle: 'calendar' as const,
  currentSeason: 2049,
  fileName: 'x.csv',
};

describe('an import that moves on to a new season', () => {
  const mine = save(
    [
      player('In FM', { transferStatus: 'loaned-out' }),
      player('Typed', { added: true }),
      player('Away', { added: true, transferStatus: 'loaned-out' }),
      player('Sold', { added: true, transferStatus: 'leaving' }),
      player('Listed', { added: true, transferStatus: 'transfer-listed' }),
    ],
    [player('Wanted', { target: true, age: 17 })],
  );
  const rows = [row('In FM', { age: 21 })];

  it('makes everyone the export leaves out a year older, and ends loans and departures', () => {
    const preview = planImport(rows, mine, [], choose({ season: 2049 }));
    const by = new Map(preview.players.map((p) => [p.name, p]));
    expect(by.get('Typed')!.age).toBe(21);
    expect(by.get('Away')).toMatchObject({ age: 21 });
    expect(by.get('Away')!.transferStatus).toBeUndefined();
    expect(by.get('In FM')!.transferStatus).toBeUndefined();
    expect(by.get('In FM')!.age).toBe(21);
    expect(by.get('Listed')!.transferStatus).toBe('transfer-listed');
    expect(by.has('Sold')).toBe(false);
    expect(preview.leaving.map((p) => p.name)).toEqual(['Sold']);
    expect(preview.turn).toMatchObject({ applied: true, years: 1 });
    expect(preview.turn!.back.map((p) => p.name)).toEqual(['In FM', 'Away']);
    expect(preview.turn!.gone.map((p) => p.name)).toEqual(['Sold']);
    expect(buildSave(preview, details, mine).shortlist[0].age).toBe(18);
  });

  it('changes nobody when the season is only corrected, stays the same or goes back', () => {
    const corrected = planImport(rows, mine, [], choose({ season: 2049, sameSeason: true }));
    expect(corrected.turn).toMatchObject({ applied: false });
    for (const preview of [
      corrected,
      planImport(rows, mine, [], choose({ season: 2048 })),
      planImport(rows, mine, [], choose({ season: 2047 })),
      planImport(rows, mine),
    ]) {
      const kept = preview.players.filter((p) => p.name !== 'In FM');
      expect(kept).toEqual(mine.players.slice(1));
      expect(preview.shortlist).toEqual(mine.shortlist);
      expect(preview.leaving).toEqual([]);
    }
    expect(planImport(rows, mine, [], choose({ season: 2048 })).turn).toBeNull();
  });

  it("takes the export's word on a status over the calendar", () => {
    const again = planImport(
      [row('In FM', { age: 21, transferStatus: 'loaned-out' })],
      mine,
      [],
      choose({ season: 2049 }),
    );
    expect(again.players[0].transferStatus).toBe('loaned-out');
    expect(again.turn!.back.map((p) => p.name)).toEqual(['Away']);
  });

  it('keeps a player marked as leaving who is still in the export, or whose row could not be read', () => {
    const squad = save([
      player('Still here', { transferStatus: 'leaving' }),
      player('Unread', { transferStatus: 'leaving' }),
    ]);
    const issue = { row: 2, player: 'Unread', message: '', skipped: true };
    const preview = planImport([row('Still here')], squad, [issue], choose({ season: 2049 }));
    expect(preview.leaving).toEqual([]);
    expect(preview.players.map((p) => p.transferStatus)).toEqual([undefined, undefined]);
    expect(preview.players[1].age).toBe(21);
    expect(preview.turn!.stayed.map((p) => p.name)).toEqual(['Still here', 'Unread']);
  });

  it('moves a hand-edited age along', () => {
    const squad = save([player('Edited', { age: 25, fm: { age: 24 } })]);
    const season = choose({ season: 2049 });
    expect(planImport([row('Edited', { age: 26 })], squad, [], season).edits).toEqual([]);
    const differs = planImport([row('Edited', { age: 25 })], squad, [], season);
    expect(differs.edits[0]).toMatchObject({ yours: '26', fm: '25' });
    expect(differs.players[0].age).toBe(26);
  });

  it('says nothing when it changes nobody', () => {
    const squad = save([player('In FM')]);
    expect(planImport(rows, squad, [], choose({ season: 2049 })).turn).toBeNull();
    expect(planImport(rows, null, [], choose({ season: 2049 })).turn).toBeNull();
  });
});

describe('a target who is in the export', () => {
  const target = player('João Pires', {
    id: 't-1',
    target: true,
    known: 'Pires',
    club: 'Elsewhere',
    note: 'watch',
    homegrown: 'nation',
    clubContract: '2050-06-30',
    ability: 3.5,
  });
  const mine = save([player('In FM')], [target, player('Other', { id: 't-2', target: true })]);
  const rows = [row('In FM'), row('Joao  Pires', { age: 21, contractExpires: '2052-11-30' })];

  it('joins the squad under their own id, and leaves the shortlist', () => {
    const preview = planImport(rows, mine);
    expect(preview.targetsSeen).toMatchObject([{ same: true, target: { id: 't-1' } }]);
    expect(preview.arriving).toEqual([
      {
        id: 't-1',
        name: 'Joao  Pires',
        known: 'Pires',
        age: 21,
        nationality: 'EST',
        positions: { MC: 4 },
        ability: 3.5,
        potential: 4,
        homegrown: 'nation',
        contractExpires: '2052-11-30',
      },
    ]);
    expect(preview.shortlist.map((t) => t.id)).toEqual(['t-2']);
  });

  it('stays a target when the user says it is someone else', () => {
    const preview = planImport(rows, mine, [], choose({ joined: new Map([['t-1', false]]) }));
    expect(preview.arriving[0].id).not.toBe('t-1');
    expect(preview.shortlist).toEqual(mine.shortlist);
  });

  it('is taken for someone else at first when age or positions are far off', () => {
    for (const over of [{ age: 30 }, { positions: { GK: 4 as const } }]) {
      const other = [row('João Pires', over)];
      expect(planImport(other, mine).targetsSeen[0].same).toBe(false);
      const joined = new Map([['t-1', true]]);
      expect(planImport(other, mine, [], choose({ joined })).arriving[0].id).toBe('t-1');
    }
  });

  it('is not asked about when the squad already has that player', () => {
    const squad = save([player('João Pires')], [target]);
    expect(planImport([row('João Pires')], squad).targetsSeen).toEqual([]);
  });

  it('gives one row to one target, the closest', () => {
    const twins = save([], [player('Twin', { id: 'a', age: 30 }), player('Twin', { id: 'b' })]);
    const preview = planImport([row('Twin')], twins);
    expect(preview.targetsSeen.map((t) => t.target.id)).toEqual(['b']);
    expect(preview.shortlist.map((t) => t.id)).toEqual(['a']);
  });

  it('comes back when they were removed by hand before', () => {
    const squad: SaveFile = { ...mine, removed: ['João Pires'] };
    const back = planImport([row('João Pires')], squad);
    expect(back.arriving.map((p) => p.id)).toEqual(['t-1']);
    expect(back.removed).toEqual([]);
    const joined = new Map([['t-1', false]]);
    const out = planImport([row('João Pires')], squad, [], choose({ joined }));
    expect(out.arriving).toEqual([]);
    expect(out.removed).toEqual(['João Pires']);
  });

  it('is compared at their age in the new season', () => {
    const squad = save([], [player('Old', { id: 'o', age: 20 })]);
    const preview = planImport([row('Old', { age: 23 })], squad, [], choose({ season: 2049 }));
    expect(preview.targetsSeen[0].same).toBe(true);
  });
});
