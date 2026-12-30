import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { CustomFormation, Player, SaveFile } from '../domain/models';
import { nextSeason } from '../domain/new-season';
import {
  buildSave,
  guessCurrentSeason,
  guessSeasonStyle,
  planImport,
  shortCode,
} from './import-plan';
import { emptySave } from './manual-save';
import { ImportedPlayer, ImportIssue } from './parse-squad';

const row = (over: Partial<ImportedPlayer> = {}): ImportedPlayer => ({
  name: 'New Player',
  age: 20,
  positions: { MC: 4 },
  ability: { min: 2.5, max: 2.5 },
  potential: { min: 3, max: 4 },
  contractExpires: '2049-11-30',
  ...over,
});

// The fictional squad as if the user had imported it before.
const mine: SaveFile = { ...FICTIONAL_SAVE, sample: false };
const ashworth = mine.players.find((p) => p.name === 'Tom Ashworth')!;
/** What a row needs to be Ashworth's. */
const asAshworth = { name: 'Tom Ashworth', age: ashworth.age, positions: ashworth.positions };

describe('planImport', () => {
  it('treats everyone as arriving on a first import', () => {
    const preview = planImport([row({ name: 'A' }), row({ name: 'B' })], null);
    expect(preview.firstImport).toBe(true);
    expect(preview.arriving.map((p) => p.name)).toEqual(['A', 'B']);
    expect(preview.staying).toEqual([]);
    expect(preview.leaving).toEqual([]);
  });

  it('ignores a sample squad', () => {
    const preview = planImport([row({ name: 'Tom Ashworth' })], FICTIONAL_SAVE);
    expect(preview.firstImport).toBe(true);
    expect(preview.leaving).toEqual([]);
  });

  it('matches by name, keeps ids and lists what changed', () => {
    const preview = planImport(
      [
        row({
          ...asAshworth,
          ability: { min: 3.5, max: 3.5 },
          potential: { min: 3.5, max: 3.5 },
          contractExpires: '2030-06-30',
        }),
        row({ name: 'Somebody New' }),
      ],
      mine,
    );
    const stay = preview.staying[0];
    expect(stay.player.id).toBe(ashworth.id);
    expect(stay.changes).toEqual([{ label: 'Contract', from: '30 Jun 2028', to: '30 Jun 2030' }]);
    expect(preview.arriving.map((p) => p.name)).toEqual(['Somebody New']);
    expect(preview.leaving.length).toBe(mine.players.length - 1);
    expect(preview.firstImport).toBe(false);
  });

  it('keeps a player whose row was skipped instead of treating them as gone', () => {
    const issues = [
      { row: 1, player: 'Tom Ashworth', column: 'position' as const, message: 'x', skipped: true },
    ];
    const preview = planImport([row({ name: 'Somebody New' })], mine, issues);
    expect(preview.leaving.map((p) => p.name)).not.toContain('Tom Ashworth');
    expect(preview.staying).toEqual([{ player: ashworth, changes: [], unread: true }]);
    expect(preview.players).toContain(ashworth);
  });

  it('keeps the stored value when a cell could not be read', () => {
    const imported = row({
      ...asAshworth,
      ability: { min: 3.5, max: 3.5 },
      potential: undefined,
      contractExpires: undefined,
      unread: ['contractExpires', 'potential'],
    });
    const [stay] = planImport([imported, row()], mine).staying;
    expect(stay.player.contractExpires).toBe(ashworth.contractExpires);
    expect(stay.player.potential).toBe(ashworth.potential);
    expect(stay.changes).toEqual([]);
  });

  it('keeps stored values for columns the export does not have', () => {
    const typed = {
      ...ashworth,
      nationality: 'ENG',
      squadStatus: 'Star Player',
      potential: 4,
      potentialMax: 5,
      added: true,
    };
    const save = { ...mine, players: [typed] };
    const bare = {
      ...asAshworth,
      ability: undefined,
      potential: undefined,
      contractExpires: undefined,
      squadStatus: undefined,
      nationality: undefined,
    };
    const { staying, arriving } = planImport([row(bare), row({ ...bare, name: 'Ari Uus' })], save);
    for (const key of [
      'ability',
      'potential',
      'potentialMax',
      'contractExpires',
      'squadStatus',
      'nationality',
    ] as const)
      expect(staying[0].player[key], key).toBe(typed[key]);
    expect(arriving[0]).toMatchObject({ name: 'Ari Uus', ability: 0, potential: 0 });

    // A column that is there still wins, and potential never ends up below ability.
    const better = row({ ...bare, ability: { min: 4.5, max: 4.5 } });
    const { player } = planImport([better], save).staying[0];
    expect(player).toMatchObject({ ability: 4.5, potential: 4.5, potentialMax: 5 });

    // Blank for one player only: the column exists, so FM's blank counts.
    const other = row({ ...bare, name: 'Ari Uus', contractExpires: '2050-06-30' });
    expect(planImport([row(bare), other], save).staying[0].player.contractExpires).toBeUndefined();
  });

  it('gives new players readable ids that never clash', () => {
    const preview = planImport([row({ name: 'Joël Müller' }), row({ name: 'Joël Müller' })], null);
    expect(preview.players.map((p) => p.id)).toEqual(['joel-muller', 'joel-muller-2']);
  });

  it('keeps potential ranges and uses the low end of an ability range', () => {
    const preview = planImport([row({ ability: { min: 2, max: 3 } })], null);
    const [p] = preview.players;
    expect(p.ability).toBe(2);
    expect([p.potential, p.potentialMax]).toEqual([3, 4]);
    expect(preview.abilityRanges).toBe(1);
  });
});

describe('planImport and transfer status', () => {
  it('keeps the stored status when the export does not say, and takes a new one', () => {
    const listed: SaveFile = {
      ...mine,
      players: mine.players.map((p) => (p.id === ashworth.id ? { ...p, transferStatus: 'loan-listed' } : p)),
    };
    const keep = planImport([row(asAshworth)], listed);
    expect(keep.staying[0].player.transferStatus).toBe('loan-listed');
    const change = planImport([row({ ...asAshworth, transferStatus: 'loaned-out' })], listed);
    expect(change.staying[0].player.transferStatus).toBe('loaned-out');
    expect(change.staying[0].changes).toContainEqual({
      label: 'Transfer status',
      from: 'Loan listed',
      to: 'Loaned out',
    });
    const cleared = planImport([row({ ...asAshworth, transferStatus: null })], listed);
    expect(cleared.staying[0].player.transferStatus).toBeUndefined();
  });
});

describe('planImport with hand edits', () => {
  // Ashworth's contract was renewed by hand to 2031; FM had 2028.
  const edited = {
    ...ashworth,
    contractExpires: '2031-06-30',
    fm: { contractExpires: '2028-06-30' },
  };
  const withEdit: SaveFile = {
    ...mine,
    players: mine.players.map((p) => (p.id === ashworth.id ? edited : p)),
  };
  const ashRow = (over: Partial<ImportedPlayer> = {}) =>
    row({
      name: 'Tom Ashworth',
      age: ashworth.age,
      nationality: ashworth.nationality,
      positions: ashworth.positions,
      ability: { min: ashworth.ability, max: ashworth.ability },
      potential: { min: ashworth.potential, max: ashworth.potential },
      contractExpires: '2028-06-30',
      ...over,
    });

  it('keeps an edit and lists it next to what FM says', () => {
    const preview = planImport([ashRow()], withEdit);
    const ash = preview.players.find((p) => p.id === ashworth.id)!;
    expect(ash.contractExpires).toBe('2031-06-30');
    expect(ash.fm).toEqual({ contractExpires: '2028-06-30' });
    expect(preview.edits).toEqual([
      expect.objectContaining({
        key: `${ashworth.id}:contractExpires`,
        name: 'Tom Ashworth',
        label: 'Contract ends',
        yours: '30 Jun 2031',
        fm: '30 Jun 2028',
        useFm: false,
      }),
    ]);
    expect(preview.staying.find((s) => s.player.id === ashworth.id)!.changes).toEqual([]);
  });

  it("takes FM's value when picked, and the edit is gone", () => {
    const useFm = new Set([`${ashworth.id}:contractExpires`]);
    const preview = planImport([ashRow()], withEdit, [], { useFm, bringBack: new Set() });
    const ash = preview.players.find((p) => p.id === ashworth.id)!;
    expect(ash.contractExpires).toBe('2028-06-30');
    expect(ash.fm).toBeUndefined();
    expect(preview.edits[0].useFm).toBe(true);
  });

  it('drops an edit quietly once FM agrees with it', () => {
    const preview = planImport([ashRow({ contractExpires: '2031-06-30' })], withEdit);
    expect(preview.edits).toEqual([]);
    expect(preview.players.find((p) => p.id === ashworth.id)!.fm).toBeUndefined();
  });

  it('keeps an edit when the export could not say', () => {
    const other = row();
    const unread = ashRow({ contractExpires: undefined, unread: ['contractExpires'] });
    const a = planImport([unread, other], withEdit);
    const b = planImport([ashRow({ contractExpires: undefined })], withEdit);
    for (const preview of [a, b]) {
      expect(preview.edits).toEqual([]);
      const ash = preview.players.find((p) => p.id === ashworth.id)!;
      expect(ash.contractExpires).toBe('2031-06-30');
      expect(ash.fm).toEqual({ contractExpires: '2028-06-30' });
    }
  });

  it('keeps homegrown status the export says nothing about', () => {
    const save = { ...mine, players: [{ ...ashworth, homegrown: 'nation' as const }] };
    const unknown = planImport([ashRow()], save);
    expect(unknown.players[0].homegrown).toBe('nation');
    expect(unknown.staying[0].changes).toEqual([]);
    const notHomegrown = planImport([ashRow({ homegrown: null })], save);
    expect(notHomegrown.players[0].homegrown).toBeUndefined();
    expect(notHomegrown.staying[0].changes).toContainEqual({
      label: 'Homegrown',
      from: 'Trained in nation',
      to: 'Not homegrown',
    });
  });

  it('keeps a homegrown edit, and lists it when FM says otherwise', () => {
    const marked = { ...ashworth, homegrown: 'club' as const, fm: { homegrown: null } };
    const save = { ...mine, players: [marked] };
    const silent = planImport([ashRow({ contractExpires: ashworth.contractExpires })], save);
    expect(silent.edits).toEqual([]);
    expect(silent.players[0]).toMatchObject({ homegrown: 'club', fm: { homegrown: null } });
    const says = planImport(
      [ashRow({ contractExpires: ashworth.contractExpires, homegrown: 'nation' })],
      save,
    );
    expect(says.edits).toEqual([
      expect.objectContaining({ field: 'homegrown', yours: 'Trained at club', fm: 'Trained in nation' }),
    ]);
    expect(says.players[0]).toMatchObject({ homegrown: 'club', fm: { homegrown: 'nation' } });
  });

  it('still finds a player renamed by hand', () => {
    const renamed = { ...ashworth, name: 'Thomas Ashworth', fm: { name: 'Tom Ashworth' } };
    const save = { ...mine, players: [renamed] };
    const preview = planImport([ashRow({ contractExpires: ashworth.contractExpires })], save);
    expect(preview.leaving).toEqual([]);
    expect(preview.players[0]).toMatchObject({ id: ashworth.id, name: 'Thomas Ashworth' });
  });

  it('keeps players added by hand who are not in the export', () => {
    const hart = { ...ashworth, id: 'm-1', name: 'Jamie Hart', added: true };
    const preview = planImport([ashRow()], { ...mine, players: [ashworth, hart] });
    expect(preview.addedKept).toEqual([hart]);
    expect(preview.leaving).toEqual([]);
    expect(preview.players).toContain(hart);
  });

  it('leaves out players removed by hand unless brought back', () => {
    const save = { ...mine, players: [ashworth], removed: ['Somebody Gone'] };
    const rows = [
      ashRow({ contractExpires: ashworth.contractExpires }),
      row({ name: 'Somebody Gone' }),
    ];

    const kept = planImport(rows, save);
    expect(kept.arriving).toEqual([]);
    expect(kept.removedSeen).toEqual([{ name: 'Somebody Gone', back: false }]);
    expect(kept.removed).toEqual(['Somebody Gone']);

    const back = planImport(rows, save, [], {
      useFm: new Set(),
      bringBack: new Set(['Somebody Gone']),
    });
    expect(back.arriving.map((p) => p.name)).toEqual(['Somebody Gone']);
    expect(back.removedSeen).toEqual([{ name: 'Somebody Gone', back: true }]);
    expect(back.removed).toEqual([]);
  });
});

describe('updating without Best Pos', () => {
  const nuno = { ...ashworth, id: 'n', name: 'Nuno Ferreira', positions: { AMC: 4, MC: 3 } as const };
  const update = (positions: ImportedPlayer['positions'], player: Player = nuno) =>
    planImport([row({ name: 'Nuno Ferreira', age: nuno.age, positions })], { ...mine, players: [player] });

  it('keeps who was Natural, for the positions the export still lists', () => {
    expect(update({ AMC: 3, MC: 3, DM: 3 }).players[0].positions).toEqual({ AMC: 4, MC: 3, DM: 3 });
    expect(update({ MC: 3 }).players[0].positions).toEqual({ MC: 3 });
  });

  it("follows the export's Best Pos when it has one", () => {
    expect(update({ AMC: 3, MC: 4 }).players[0].positions).toEqual({ AMC: 3, MC: 4 });
  });

  it('keeps positions changed by hand, and offers what FM had', () => {
    const edited = { ...nuno, positions: { ST: 4 } as const, fm: { positions: nuno.positions } };
    const preview = update({ AMC: 3, MC: 3 }, edited);
    expect(preview.players[0].positions).toEqual({ ST: 4 });
    expect(preview.players[0].fm).toEqual({ positions: { AMC: 4, MC: 3 } });
    const taken = planImport(
      [row({ name: 'Nuno Ferreira', age: nuno.age, positions: { AMC: 3, MC: 3 } })],
      { ...mine, players: [edited] },
      [],
      { useFm: new Set(['n:positions']), bringBack: new Set() },
    );
    expect(taken.players[0].positions).toEqual({ AMC: 4, MC: 3 });
  });
});

describe('a blank rating in an export', () => {
  const update = (over: Partial<ImportedPlayer>, player: Player = ashworth) =>
    planImport([row({ ...asAshworth, ...over }), row()], { ...mine, players: [player] });

  it('keeps the stored one', () => {
    const range = { ...ashworth, ability: 2, potential: 3, potentialMax: 4 };
    const [stay] = update({ ability: undefined, potential: undefined }, range).staying;
    expect(stay.player).toMatchObject({ ability: 2, potential: 3, potentialMax: 4 });
    expect(update({ ability: undefined }, range).players[0].ability).toBe(2);
    const raised = update({ ability: { min: 3.5, max: 3.5 }, potential: undefined }, range);
    expect(raised.players[0]).toMatchObject({ ability: 3.5, potential: 3.5, potentialMax: 4 });
  });

  it('keeps an edit and the value FM had before it', () => {
    const edited = { ...ashworth, ability: 1, fm: { ability: 3.5 } };
    const preview = update({ ability: undefined }, edited);
    expect(preview.players[0]).toMatchObject({ ability: 1, fm: { ability: 3.5 } });
    expect(preview.edits).toEqual([]);
  });

  it('leaves a new player without one', () => {
    const { arriving } = update({ name: 'Ari Uus', ability: undefined, potential: undefined });
    expect(arriving[0]).toMatchObject({ name: 'Ari Uus', ability: 0, potential: 0 });
  });
});

describe('names that need a closer look', () => {
  const striker: Player = { ...ashworth, id: 'st', name: 'Tiago', age: 22, positions: { ST: 4 } };
  const keeper: Player = { ...ashworth, id: 'gk', name: 'Tiago', age: 33, positions: { GK: 4 } };
  const stRow = (over: Partial<ImportedPlayer> = {}) =>
    row({ name: 'Tiago', age: 23, positions: { ST: 4, AMC: 3 }, ...over });
  const gkRow = (over: Partial<ImportedPlayer> = {}) =>
    row({ name: 'Tiago', age: 34, positions: { GK: 4 }, ...over });
  const save = (players: Player[], removed?: string[]): SaveFile => ({ ...mine, players, removed });
  const ages = (preview: ReturnType<typeof planImport>) =>
    Object.fromEntries(preview.players.map((p) => [p.id, p.age]));

  it('keeps namesakes apart whatever the order of the rows', () => {
    for (const rows of [
      [stRow(), gkRow()],
      [gkRow(), stRow()],
    ]) {
      expect(ages(planImport(rows, save([striker, keeper])))).toEqual({ st: 23, gk: 34 });
    }
  });

  it('works out ages together, so namesakes a year apart can both be a year older', () => {
    const older = { ...striker, id: 'older', age: 23 };
    const rows = [stRow({ age: 24 }), stRow({ age: 23 })];
    for (const order of [rows, [...rows].reverse()]) {
      expect(ages(planImport(order, save([striker, older])))).toEqual({ st: 23, older: 24 });
    }
  });

  it('tells namesakes with the same age and positions apart by their ratings', () => {
    const [a, b] = [1, 4].map((ability) => ({ ...striker, id: `a${ability}`, ability }));
    const rows = [4, 1].map((n) => stRow({ ability: { min: n, max: n } }));
    for (const order of [rows, [...rows].reverse()]) {
      const { players } = planImport(order, save([a, b]));
      expect(Object.fromEntries(players.map((p) => [p.id, p.ability]))).toEqual({ a1: 1, a4: 4 });
    }
  });

  it('lets the right one leave, and the right one arrive', () => {
    const left = planImport([gkRow()], save([striker, keeper]));
    expect(left.leaving.map((p) => p.id)).toEqual(['st']);
    expect(ages(left)).toEqual({ gk: 34 });
    const joined = planImport([stRow(), gkRow()], save([keeper]));
    expect(joined.staying.map((s) => s.player.id)).toEqual(['gk']);
    expect(joined.arriving.map((p) => p.age)).toEqual([23]);
  });

  it('takes someone whose age or positions cannot be theirs for another person', () => {
    for (const other of [
      stRow({ age: 33 }),
      stRow({ age: 18 }),
      stRow({ positions: { GK: 4 } }),
      stRow({ age: 33, positions: { GK: 4 } }),
    ]) {
      const preview = planImport([other], save([striker]));
      expect(preview.leaving.map((p) => p.id)).toEqual(['st']);
      expect(preview.arriving.map((p) => [p.id, p.age])).toEqual([['tiago', other.age]]);
    }
    // Also with a namesake who stayed.
    const both = planImport([gkRow(), gkRow({ age: 17 })], save([striker, keeper]));
    expect(both.staying.map((s) => s.player.id)).toEqual(['gk']);
    expect(both.leaving.map((p) => p.id)).toEqual(['st']);
    expect(both.arriving.map((p) => p.age)).toEqual([17]);
  });

  it('still knows a player who learned a position, or whose positions could not all be read', () => {
    const learned = stRow({ age: 24, positions: { AML: 4, ST: 3 } });
    expect(ages(planImport([learned], save([striker])))).toEqual({ st: 24 });
    const partly = stRow({ positions: { AML: 3 }, unread: ['position'] });
    expect(ages(planImport([partly], save([striker])))).toEqual({ st: 23 });
  });

  it('knows a whole squad from an export some seasons later or earlier, whatever the season says', () => {
    const squad = mine.players;
    const rows = (years: number) =>
      squad.map((p, i) => row({ name: p.name, age: p.age + years + (i % 2), positions: p.positions }));
    for (const years of [6, 1, 0, -4]) {
      const preview = planImport(rows(years), mine);
      expect([preview.arriving, preview.leaving]).toEqual([[], []]);
      // Someone who didn't age along with the rest is someone else.
      const [first, ...rest] = rows(years);
      const swapped = planImport([{ ...first, age: first.age + 6 }, ...rest], mine);
      expect(swapped.leaving.map((p) => p.id)).toEqual([squad[0].id]);
    }
  });

  it('goes by the season with too few players to tell', () => {
    const later = (season: number | null) =>
      planImport([stRow({ age: striker.age + 5 })], save([striker]), [], {
        useFm: new Set(),
        bringBack: new Set(),
        season,
      });
    expect(later(mine.currentSeason + 5).leaving).toEqual([]);
    expect(later(null).leaving.map((p) => p.id)).toEqual(['st']);
  });

  it('lets a removal cover one player only', () => {
    for (const rows of [
      [stRow(), gkRow()],
      [gkRow(), stRow()],
    ]) {
      const preview = planImport(rows, save([keeper], ['Tiago']));
      expect(ages(preview)).toEqual({ gk: 34 });
      expect([preview.arriving, preview.leaving]).toEqual([[], []]);
      expect(preview.removedSeen).toEqual([{ name: 'Tiago', back: false }]);
      expect(preview.removed).toEqual(['Tiago']);
    }
    // Nobody kept: the oldest is the removed one, the other is new.
    const fresh = planImport([stRow(), gkRow()], save([], ['Tiago']));
    expect(fresh.arriving.map((p) => p.age)).toEqual([23]);
    const both = planImport([stRow(), gkRow()], save([], ['Tiago', 'Tiago']));
    expect(both.players).toEqual([]);
    expect(both.removedSeen.length).toBe(1);
    expect(both.removed).toEqual(['Tiago', 'Tiago']);
  });

  it("doesn't take the removed player for the one who was kept", () => {
    const preview = planImport([stRow()], save([keeper], ['Tiago']));
    expect(preview.leaving.map((p) => p.id)).toEqual(['gk']);
    expect(preview.removedSeen).toEqual([{ name: 'Tiago', back: false }]);
  });

  it('brings a removed player back next to a namesake', () => {
    const choices = { useFm: new Set<string>(), bringBack: new Set(['Tiago']) };
    const back = planImport([stRow(), gkRow()], save([keeper], ['Tiago']), [], choices);
    expect(back.staying.map((s) => s.player.id)).toEqual(['gk']);
    expect(back.arriving.map((p) => p.age)).toEqual([23]);
    expect(back.removed).toEqual([]);
  });

  it('still knows a player a new season made older than their birthday has', () => {
    const { save: next } = nextSeason(save([keeper], ['Tiago']));
    const preview = planImport([stRow(), gkRow({ age: keeper.age })], next);
    expect(preview.staying.map((s) => s.player.id)).toEqual(['gk']);
    expect(preview.leaving).toEqual([]);
    expect(preview.removedSeen).toEqual([{ name: 'Tiago', back: false }]);
  });

  it("keeps one namesake's unreadable value without holding back the other's", () => {
    const rows = [
      stRow({ contractExpires: undefined, unread: ['contractExpires'] }),
      gkRow({ contractExpires: '2055-06-30' }),
    ];
    const by = new Map(planImport(rows, save([striker, keeper])).players.map((p) => [p.id, p]));
    expect(by.get('st')!.contractExpires).toBe(striker.contractExpires);
    expect(by.get('gk')!.contractExpires).toBe('2055-06-30');
  });

  it('keeps the nation, and an edit to it, when the export leaves it blank', () => {
    const edited = { ...keeper, nationality: 'POR', fm: { nationality: 'BRA' } };
    const rows = [stRow({ nationality: undefined }), gkRow({ nationality: undefined }), row({ nationality: 'EST' })];
    const by = new Map(
      planImport(rows, save([{ ...striker, nationality: 'BRA' }, edited])).players.map((p) => [p.id, p]),
    );
    expect(by.get('st')!.nationality).toBe('BRA');
    expect(by.get('gk')).toMatchObject({ nationality: 'POR', fm: { nationality: 'BRA' } });
  });

  it('matches a player removed and then typed in again', () => {
    const again = { ...striker, id: 'm-1', added: true };
    const preview = planImport([stRow()], save([again], ['Tiago']));
    expect(preview.staying.map((s) => s.player.id)).toEqual(['m-1']);
    expect([preview.addedKept, preview.removedSeen]).toEqual([[], []]);
  });

  it("doesn't give a row to someone whose own row couldn't be read", () => {
    const issues = [
      { row: 1, player: 'Tiago', column: 'age' as const, message: 'x', skipped: true },
    ];
    const preview = planImport([stRow()], save([keeper]), issues);
    expect(preview.players.find((p) => p.id === 'gk')).toBe(keeper);
    expect(preview.arriving.map((p) => p.age)).toEqual([23]);
  });

  it('matches accents stored in another form and keeps the stored name', () => {
    const [nfc, nfd] = ['NFC', 'NFD'].map((form) => 'Joonas Vähälä'.normalize(form));
    for (const [stored, read] of [
      [nfc, nfd],
      [nfd, nfc],
    ]) {
      const preview = planImport([stRow({ name: read })], save([{ ...striker, name: stored }]));
      expect(preview.players.map((p) => [p.id, p.name])).toEqual([['st', stored]]);
      expect(planImport([row({ name: read })], save([], [stored])).players).toEqual([]);
    }
  });

  it('matches a nickname in quotes stored without them', () => {
    const chico = { ...striker, name: 'Juan Chico Paz' };
    const preview = planImport([stRow({ name: 'Juan "Chico" Paz' })], save([chico]));
    expect(preview.players.map((p) => [p.id, p.name])).toEqual([['st', 'Juan Chico Paz']]);
  });
});

describe('importing into a save started by hand', () => {
  const details = {
    name: 'Harju',
    club: 'Harju Athletic',
    game: 'FM26',
    seasonStyle: 'calendar',
    currentSeason: 2048,
  } as const;
  const file = { ...details, fileName: 'first-team.rtf' };

  it('matches typed players by name and keeps the rest', () => {
    const typed = { ...ashworth, id: 'm-1', ability: 1, added: true };
    const other = { ...ashworth, id: 'm-2', name: 'Jamie Hart', added: true };
    const save = { ...emptySave(details), players: [typed, other] };
    const preview = planImport([row(asAshworth), row({ name: 'Ari Uus' })], save);
    expect(preview.staying.map((s) => s.player.id)).toEqual(['m-1']);
    expect(preview.arriving.map((p) => p.name)).toEqual(['Ari Uus']);
    expect(preview.addedKept).toEqual([other]);
    expect(preview.leaving).toEqual([]);

    const updated = buildSave(preview, file, save);
    expect(updated).toMatchObject({ id: save.id, game: 'FM26' });
    expect(updated.dataNote).toBe('Imported from first-team.rtf');
    expect(updated.players.length).toBe(3);
    // Matched players are FM's from now on, with FM's figures.
    expect(updated.players[0]).toMatchObject({ id: 'm-1', ability: 2.5 });
    expect(updated.players[0].added).toBeUndefined();
  });

  describe('typed without the accents', () => {
    const typed = { ...ashworth, id: 'm-1', name: 'joao  muller', added: true };
    const saveWith = (...players: Player[]): SaveFile => ({ ...emptySave(details), players });
    const joao = (over: Partial<ImportedPlayer> = {}) =>
      row({ name: 'João Müller', age: typed.age + 1, positions: typed.positions, ...over });

    it("is the export's player, and takes FM's name", () => {
      const preview = planImport([joao()], saveWith(typed));
      expect(preview.players.map((p) => [p.id, p.name])).toEqual([['m-1', 'João Müller']]);
      expect([preview.arriving, preview.addedKept]).toEqual([[], []]);
      expect(preview.staying[0].changes[0]).toEqual({
        label: 'Name',
        from: 'joao  muller',
        to: 'João Müller',
      });
      // The next import goes by FM's name.
      const next = planImport([joao()], { ...saveWith(), players: preview.players });
      expect(next.staying.map((s) => s.player.id)).toEqual(['m-1']);
    });

    it('stays apart from someone of another age or position', () => {
      for (const over of [{ age: ashworth.age + 9 }, { positions: { ST: 4 } }] as const) {
        const preview = planImport([joao(over)], saveWith(typed));
        expect(preview.addedKept.map((p) => p.id)).toEqual(['m-1']);
        expect(preview.arriving.length).toBe(1);
      }
    });

    it("leaves FM's own players, and exact matches, alone", () => {
      const { added, ...own } = typed;
      expect(added).toBe(true);
      expect(planImport([joao()], saveWith(own)).leaving.map((p) => p.id)).toEqual(['m-1']);
      const exact = { ...typed, id: 'm-2', name: 'João Müller' };
      const both = planImport([joao()], saveWith(typed, exact));
      expect(both.staying.map((s) => s.player.id)).toEqual(['m-2']);
      expect(both.addedKept.map((p) => p.id)).toEqual(['m-1']);
    });

    it('is not taken for the player who was removed, or for a row that could not be read', () => {
      const removed = planImport([joao()], { ...saveWith(typed), removed: ['João Müller'] });
      expect(removed.staying.map((s) => s.player.id)).toEqual(['m-1']);
      expect(removed.removedSeen).toEqual([]);
      const issue = { player: 'João Müller', message: '', skipped: true } as ImportIssue;
      const unread = planImport([joao()], saveWith(typed), [issue]);
      expect(unread.addedKept.map((p) => p.id)).toEqual(['m-1']);
    });
  });

  it('fills an empty one, keeping its id and shortlist', () => {
    const save = { ...emptySave(details), shortlist: mine.shortlist };
    const preview = planImport([row()], save);
    expect(preview.firstImport).toBe(true);
    const updated = buildSave(preview, file, save);
    expect(updated.id).toBe(save.id);
    expect(updated.shortlist).toEqual(mine.shortlist);
    expect(updated.players.length).toBe(1);
  });
});

describe('buildSave', () => {
  it('names the save and keeps the shortlist on a re-import', () => {
    const preview = planImport([row()], mine);
    const save = buildSave(
      preview,
      {
        name: ' Harju 2nd go ',
        club: ' Harju Athletic ',
        game: 'FM27',
        seasonStyle: 'calendar',
        currentSeason: 2048,
        fileName: 'first-team.rtf',
      },
      mine,
    );
    expect(save).toMatchObject({
      id: mine.id,
      name: 'Harju 2nd go',
      club: 'Harju Athletic',
      shortCode: 'HA',
      game: 'FM27',
      seasonStyle: 'calendar',
      currentSeason: 2048,
      dataNote: 'Imported from first-team.rtf',
    });
    expect(save.shortlist).toEqual(mine.shortlist);
    expect(save.sample).toBeUndefined();
    expect(save.removed).toBeUndefined();
  });

  it('keeps registration rules on a re-import', () => {
    const rules = [
      {
        id: 'own',
        name: 'Veikkausliiga',
        on: true,
        maxSquad: 30,
        homegrownPlaces: 8,
        clubPlaces: 0,
        freeAge: 0,
        freeClubOnly: false,
      },
    ];
    const withRules = { ...mine, rules };
    const details = {
      name: 'x',
      club: 'Harju Athletic',
      game: 'FM27' as const,
      seasonStyle: 'calendar' as const,
      currentSeason: 2048,
      fileName: 'a.csv',
    };
    expect(buildSave(planImport([row()], withRules), details, withRules).rules).toBe(rules);
    expect(buildSave(planImport([row()], null), details, null).rules).toBeUndefined();
  });

  it('keeps custom formations on a re-import', () => {
    const formations = [{ id: 'own-1', name: 'Lopsided' }] as unknown as CustomFormation[];
    const withFormations = { ...mine, formations };
    const details = {
      name: 'x',
      club: 'Harju Athletic',
      game: 'FM27' as const,
      seasonStyle: 'calendar' as const,
      currentSeason: 2048,
      fileName: 'a.csv',
    };
    const plan = planImport([row()], withFormations);
    expect(buildSave(plan, details, withFormations).formations).toBe(formations);
    expect(buildSave(planImport([row()], null), details, null).formations).toBeUndefined();
  });

  it('remembers players removed by hand', () => {
    const removed = { ...mine, removed: ['Somebody Gone'] };
    const save = buildSave(
      planImport([row()], removed),
      {
        name: 'x',
        club: 'Harju Athletic',
        game: 'FM27',
        seasonStyle: 'calendar',
        currentSeason: 2048,
        fileName: 'a.csv',
      },
      removed,
    );
    expect(save.removed).toEqual(['Somebody Gone']);
  });

  it('gives a new save its own id and falls back to the club for its name', () => {
    const save = buildSave(
      planImport([row()], null),
      {
        name: '',
        club: 'Harju Athletic',
        game: 'FM27',
        seasonStyle: 'calendar',
        currentSeason: 2048,
        fileName: 'a.csv',
      },
      null,
    );
    expect(save.id).not.toBe(mine.id);
    expect(save.name).toBe('Harju Athletic');
    expect(save.shortlist).toEqual([]);
  });

  it("dates the data by the user's own day, just after and just before midnight", () => {
    const details = {
      name: '',
      club: 'A',
      game: 'FM27',
      seasonStyle: 'split',
      currentSeason: 2026,
      fileName: 'a.csv',
    } as const;
    vi.useFakeTimers();
    try {
      for (const [hour, minute] of [[0, 10], [23, 50]]) {
        vi.setSystemTime(new Date(2026, 11, 25, hour, minute));
        expect(buildSave(planImport([row()], null), details, null).dataAsOf).toBe('2026-12-25');
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('makes a short code from the club name', () => {
    expect(shortCode('Harju Athletic')).toBe('HA');
    expect(shortCode('Kuopion Palloseura Juniorit Ry')).toBe('KPJ');
    expect(shortCode('Ilves')).toBe('ILV');
  });
});

describe('season guesses', () => {
  it('spots calendar-year leagues from late-year contract ends', () => {
    expect(guessSeasonStyle([row({ contractExpires: '2048-11-30' }), row()])).toBe('calendar');
    expect(guessSeasonStyle([row({ contractExpires: '2027-06-30' })])).toBe('split');
    expect(guessSeasonStyle([row({ contractExpires: undefined })])).toBeUndefined();
  });

  it('takes the earliest season a contract ends in', () => {
    const rows = [row({ contractExpires: '2050-11-30' }), row({ contractExpires: '2048-11-30' })];
    expect(guessCurrentSeason(rows, 'calendar')).toBe(2048);
    expect(guessCurrentSeason([row({ contractExpires: '2027-06-30' })], 'split')).toBe(2026);
  });

  it("dates the squad by the user's own day, not UTC", () => {
    vi.useFakeTimers();
    try {
      // Whichever side of UTC the computer is on, one of these is another day there.
      for (const at of [new Date(2026, 11, 26, 0, 5), new Date(2026, 11, 26, 23, 55)]) {
        vi.setSystemTime(at);
        const details = {
          name: 'x',
          club: 'x',
          game: 'FM27' as const,
          seasonStyle: 'split' as const,
          currentSeason: 2026,
          fileName: 'x.csv',
        };
        expect(buildSave(planImport([row()], null), details, null).dataAsOf).toBe('2026-12-26');
      }
    } finally {
      vi.useRealTimers();
    }
  });
});
