import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { Player, SaveFile, Team, teamOf } from '../domain/models';
import { FileTeam, mostlyGone, suggestTeam, wrongTeamNotice } from './file-team';
import { buildSave, ImportChoices, ImportPreview, planImport } from './import-plan';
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
const save = (players: Player[], over: Partial<SaveFile> = {}): SaveFile => ({
  ...FICTIONAL_SAVE,
  sample: undefined,
  currentSeason: 2048,
  players,
  shortlist: [],
  ...over,
});
const choose = (team: FileTeam, over: Partial<ImportChoices> = {}): ImportChoices => ({
  useFm: new Set(),
  bringBack: new Set(),
  team,
  ...over,
});
const names = (players: Player[]) => players.map((p) => p.name);
const teams = (players: Player[]) => Object.fromEntries(players.map((p) => [p.id, teamOf(p)]));
/** The save after an import, which may move it on to another season. */
const after = (preview: ImportPreview, before: SaveFile, currentSeason = before.currentSeason) =>
  buildSave(preview, { ...before, currentSeason, fileName: 'x.csv' }, before);

const mine = save([
  player('First A'),
  player('First B'),
  player('Young A', { team: 'u21', age: 17 }),
  player('Young B', { team: 'u21', age: 18 }),
  player('Kid', { team: 'u18', age: 16 }),
]);

describe('importing one team', () => {
  it('puts new players in it, and stores the first team as no team', () => {
    const [young] = planImport([row('New')], null, [], choose('u21')).players;
    expect(young.team).toBe('u21');
    expect('team' in planImport([row('New')], null, [], choose('first')).players[0]).toBe(false);
    expect('team' in planImport([row('New')], null).players[0]).toBe(false);
  });

  it('counts only players of that team as leaving, and leaves the others as they are', () => {
    const preview = planImport([row('Young A', { age: 17 })], mine, [], choose('u21'));
    expect(names(preview.leaving)).toEqual(['Young B']);
    expect(names(preview.missing)).toEqual(['Young B']);
    expect(preview.staying[0].player.team).toBe('u21');
    expect(preview.untouched).toEqual([mine.players[0], mine.players[1], mine.players[4]]);
    expect(preview.players).toEqual(expect.arrayContaining(preview.untouched));
    expect(preview.addedKept).toEqual([]);
  });

  it('keeps someone who moved to another team, with everything about them', () => {
    const edited = player('First B', { note: 'x', known: 'B', ability: 4, fm: { ability: 3 } });
    const squad = save([player('First A'), edited]);
    const moved = new Map<string, Team>([['First B', 'u21']]);
    const preview = planImport([row('First A')], squad, [], choose('first', { moved }));
    expect(preview.leaving).toEqual([]);
    expect(names(preview.missing)).toEqual(['First B']);
    expect(preview.players[1]).toEqual({ ...edited, team: 'u21' });
    // Back in the first team, nothing is left of the other.
    const back = choose('u21', { moved: new Map<string, Team>([['First B', 'first']]) });
    const u21 = after(preview, squad);
    expect(planImport([row('New')], u21, [], back).players).toContainEqual(edited);
  });

  it('ignores a move of someone who is in the file or in a team it says nothing about', () => {
    const moved = new Map<string, Team>([
      ['Young A', 'b'],
      ['First A', 'b'],
    ]);
    const rows = [row('Young A', { age: 17 }), row('Young B', { age: 18 })];
    const preview = planImport(rows, mine, [], choose('u21', { moved }));
    expect(teams(preview.players)).toMatchObject({ 'Young A': 'u21', 'First A': 'first' });
  });

  it('leaves players of another team there, updated, unless they are picked', () => {
    const rows = [
      row('First A'),
      row('First B'),
      row('Young A', { age: 18, contractExpires: '2052-06-30' }),
    ];
    const stays = planImport(rows, mine, [], choose('first'));
    expect(names(stays.otherTeam)).toEqual(['Young A']);
    expect(stays.leaving).toEqual([]);
    const young = stays.players.find((p) => p.id === 'Young A')!;
    expect(young).toMatchObject({ team: 'u21', age: 18, contractExpires: '2052-06-30' });

    const switched = new Set(['Young A']);
    const promoted = planImport(rows, mine, [], choose('first', { switched }));
    expect('team' in promoted.players.find((p) => p.id === 'Young A')!).toBe(false);
    expect(promoted.staying[2].changes).toContainEqual({
      label: 'Team',
      from: 'U21',
      to: 'First team',
    });
    expect(names(promoted.otherTeam)).toEqual(['Young A']);
  });

  it('keeps players added by hand, but lists only those of that team', () => {
    const squad = save([
      player('Typed first', { added: true }),
      player('Typed young', { added: true, team: 'u21' }),
    ]);
    const preview = planImport([row('New')], squad, [], choose('u21'));
    expect(preview.leaving).toEqual([]);
    expect(names(preview.addedKept)).toEqual(['Typed young']);
    expect(names(preview.untouched)).toEqual(['Typed first']);
  });

  it('protects a player whose row could not be read, in either team', () => {
    const issues = ['Young B', 'First A'].map((p) => ({
      row: 1,
      player: p,
      message: '',
      skipped: true,
    }));
    const preview = planImport([row('Young A', { age: 17 })], mine, issues, choose('u21'));
    expect(preview.leaving).toEqual([]);
    expect(teams(preview.players)).toEqual(teams(mine.players));
  });

  it('takes a shortlist target into it', () => {
    const target = player('Wanted', { id: 't-1', target: true });
    const squad = save(mine.players, { shortlist: [target] });
    const preview = planImport([row('Wanted')], squad, [], choose('u21'));
    expect(preview.arriving[0]).toMatchObject({ id: 't-1', team: 'u21' });
    expect(preview.arriving[0].target).toBeUndefined();
    expect(preview.shortlist).toEqual([]);
  });

  it('leaves out a player removed by hand, who joins it when brought back', () => {
    const squad = save(mine.players, { removed: ['Gone'] });
    expect(planImport([row('Gone')], squad, [], choose('u21')).arriving).toEqual([]);
    const back = choose('u21', { bringBack: new Set(['Gone']) });
    expect(planImport([row('Gone')], squad, [], back).arriving[0].team).toBe('u21');
  });
});

describe('namesakes in two teams', () => {
  const squad = save([
    player('Bo Ek', { id: 'old', age: 19 }),
    player('Bo Ek', { id: 'young', age: 18, team: 'u21' }),
  ]);

  it("gives a team's row to its own player, a birthday later too", () => {
    const u21 = planImport([row('Bo Ek', { age: 19 })], squad, [], choose('u21'));
    expect(u21.staying.map((s) => s.player.id)).toEqual(['young']);
    expect(u21.leaving).toEqual([]);
    const first = planImport([row('Bo Ek', { age: 18 })], squad, [], choose('first'));
    expect(first.staying.map((s) => s.player.id)).toEqual(['old']);
    expect(first.leaving).toEqual([]);
  });

  it('never takes a first-team player of another age or position for a youth one', () => {
    for (const over of [{ age: 29 }, { positions: { GK: 4 as const } }]) {
      const one = save([player('Bo Ek', { id: 'old', ...over })]);
      const preview = planImport([row('Bo Ek', { age: 18 })], one, [], choose('u21'));
      expect(preview.otherTeam).toEqual([]);
      expect(preview.arriving).toMatchObject([{ id: 'bo-ek', team: 'u21' }]);
      expect(preview.players).toContain(one.players[0]);
    }
  });

  it('still knows the one who was promoted by their position', () => {
    const two = save([
      player('Bo Ek', { id: 'old', age: 29, positions: { GK: 4 } }),
      player('Bo Ek', { id: 'young', age: 18, team: 'u21' }),
    ]);
    const preview = planImport([row('Bo Ek', { age: 18 })], two, [], choose('first'));
    expect(preview.otherTeam.map((p) => p.id)).toEqual(['young']);
    expect(preview.leaving.map((p) => p.id)).toEqual(['old']);
  });
});

describe('importing the whole club', () => {
  it('keeps known players in their teams, and counts anyone missing as leaving', () => {
    const rows = [row('First A'), row('Young A', { age: 17 }), row('Kid', { age: 16 })];
    const preview = planImport(rows, mine, [], choose('club'));
    expect(names(preview.leaving)).toEqual(['First B', 'Young B']);
    expect(preview.otherTeam).toEqual([]);
    expect(preview.untouched).toEqual([]);
    expect(teams(preview.players)).toEqual({ 'First A': 'first', 'Young A': 'u21', Kid: 'u18' });
  });

  it('puts new players in the team picked for them, or the first', () => {
    const rows = [row('A'), row('B'), row('Wanted')];
    const squad = save([], { shortlist: [player('Wanted', { id: 't-1', target: true })] });
    const newTeams = new Map<ImportedPlayer, Team>([
      [rows[1], 'u18'],
      [rows[2], 'b'],
    ]);
    const preview = planImport(rows, squad, [], choose('club', { newTeams }));
    expect(teams(preview.arriving)).toEqual({ a: 'first', b: 'u18', 't-1': 'b' });
    expect(preview.arrivingRows.get('t-1')).toBe(rows[2]);
  });

  it('can move a missing player to another team', () => {
    const moved = new Map<string, Team>([['Kid', 'u21']]);
    const rows = mine.players.slice(0, 4).map((p) => row(p.name, { age: p.age }));
    const preview = planImport(rows, mine, [], choose('club', { moved }));
    expect(preview.leaving).toEqual([]);
    expect(preview.players.find((p) => p.id === 'Kid')!.team).toBe('u21');
  });
});

describe('a new season, a file for each team', () => {
  const squad = save([
    player('First A', { transferStatus: 'loaned-out' }),
    player('First B'),
    player('Young A', { team: 'u21', age: 17, transferStatus: 'loaned-out' }),
    player('Young B', { team: 'u21', age: 18 }),
  ]);
  const files: Record<string, ImportedPlayer[]> = {
    first: [row('First A', { age: 21 }), row('First B', { age: 21 })],
    // Young B's birthday is still to come.
    u21: [row('Young A', { age: 18 }), row('Young B', { age: 18 })],
  };

  for (const order of [
    ['first', 'u21'],
    ['u21', 'first'],
  ] as Team[][]) {
    it(`loses and ages nobody twice: ${order.join(', then ')}`, () => {
      const next = choose(order[0], { season: 2049 });
      const one = planImport(files[order[0]], squad, [], next);
      expect(one.leaving).toEqual([]);
      expect(one.addedKept).toEqual([]);
      expect(one.turn!.aged).toEqual(one.untouched);
      const midway = after(one, squad, 2049);
      const ages = (s: SaveFile) => Object.fromEntries(s.players.map((p) => [p.id, p.age]));
      expect(ages(midway)['Young A']).toBe(18);
      expect(ages(midway)['First A']).toBe(21);
      expect(midway.players.some((p) => p.transferStatus)).toBe(false);

      const two = planImport(files[order[1]], midway, [], choose(order[1], { season: 2049 }));
      expect(two.turn).toBeNull();
      expect([two.leaving, two.arriving, two.otherTeam]).toEqual([[], [], []]);
      const done = after(two, midway);
      expect(ages(done)).toEqual({
        'First A': 21,
        'First B': 21,
        'Young A': 18,
        'Young B': 18,
      });
      expect(teams(done.players)).toEqual(teams(squad.players));
    });
  }

  it('ages nobody for a file from an earlier season', () => {
    const old = [row('Young A', { age: 16 }), row('Young B', { age: 17 })];
    const preview = planImport(old, squad, [], choose('u21', { season: 2047 }));
    expect(preview.leaving).toEqual([]);
    expect(preview.untouched).toEqual(squad.players.slice(0, 2));
  });

  it('keeps someone marked as leaving who moved instead, and does not list them as gone', () => {
    const typed = player('Typed', { added: true, transferStatus: 'leaving' });
    const both = save([player('First A'), typed]);
    const going = planImport([row('First A')], both, [], choose('first', { season: 2049 }));
    expect(names(going.leaving)).toEqual(['Typed']);
    expect(names(going.turn!.gone)).toEqual(['Typed']);
    const moved = new Map<string, Team>([['Typed', 'b']]);
    const kept = planImport([row('First A')], both, [], choose('first', { season: 2049, moved }));
    expect(kept.leaving).toEqual([]);
    expect(kept.turn!.gone).toEqual([]);
    expect(kept.players[1]).toMatchObject({ id: 'Typed', team: 'b', age: 21 });
  });
});

describe('which team a file is about', () => {
  const squad = save([
    ...['A', 'B', 'C', 'D', 'E'].map((n) => player(`First ${n}`)),
    ...['A', 'B', 'C', 'D'].map((n) => player(`Young ${n}`, { team: 'u21' })),
  ]);
  const rows = (...list: string[]) => list.map((n) => row(n));

  it('is the one more than half of the file is in', () => {
    const file = rows('Young A', 'Young B', 'Young C', 'First A', 'New');
    expect(suggestTeam(file, squad)).toBe('u21');
    expect(suggestTeam(rows('First A', 'First B', 'New'), squad)).toBe('first');
  });

  it('is not guessed from a few players, or from two teams alike', () => {
    expect(suggestTeam(rows('Young A', 'New', 'Newer'), squad)).toBeUndefined();
    expect(suggestTeam(rows('Young A', 'New'), squad)).toBeUndefined();
    expect(suggestTeam(rows('Young A', 'First A'), squad)).toBeUndefined();
  });

  const notice = (file: ImportedPlayer[], team: FileTeam) => {
    const { missing } = planImport(file, squad, [], choose(team));
    return wrongTeamNotice(mostlyGone(squad.players, missing, team), team);
  };

  it('is questioned when most of the chosen team would leave', () => {
    expect(notice(rows('New'), 'first')).toContain('None of your 5 first-team players are');
    expect(notice(rows('New', 'First A'), 'first')).toContain('4 of your 5 first-team players');
    expect(notice(rows('Young A'), 'u21')).toContain('3 of your 4 U21 players');
    expect(notice(rows('First A', 'First B', 'First C'), 'first')).toBe('');
  });

  it('is questioned for the whole club when it lacks most of one team', () => {
    const first = squad.players.slice(0, 5).map((p) => row(p.name));
    expect(notice(first, 'club')).toContain('they would leave: U21.');
    expect(notice(first, 'first')).toBe('');
  });

  it('does not count players added by hand, or one or two who go', () => {
    const typed = save(['A', 'B', 'C'].map((n) => player(n, { added: true })));
    expect(mostlyGone(typed.players, [], 'first')).toEqual([]);
    const small = [player('A'), player('B')];
    expect(mostlyGone(small, small, 'first')).toEqual([]);
  });
});
