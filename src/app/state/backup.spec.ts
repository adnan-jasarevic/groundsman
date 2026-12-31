import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { PRESETS } from '../domain/registration';
import { emptySave } from '../import/manual-save';
import {
  backupFileName,
  BackupError,
  lastBackupText,
  makeBackup,
  parseBackup,
  placeRestored,
} from './backup';

const mine = { ...FICTIONAL_SAVE, sample: undefined };
const plans = { formationId: '433', tiers: 3, plans: {} };

describe('backup files', () => {
  it('round-trips saves and their plans', () => {
    const text = JSON.stringify(makeBackup([{ save: mine, plans }]));
    expect(parseBackup(text)).toEqual([{ save: mine, plans }]);
  });

  it('round-trips a save started by hand, with or without players', () => {
    const empty = emptySave({
      name: 'Harju',
      club: 'Harju Athletic',
      game: 'FM24',
      seasonStyle: 'calendar',
      currentSeason: 2048,
    });
    const typed = { ...empty, id: 's-2', players: [{ ...mine.players[0], added: true }] };
    const entries = [
      { save: empty, plans: null },
      { save: typed, plans },
    ];
    expect(parseBackup(JSON.stringify(makeBackup(entries)))).toEqual(entries);
  });

  it('turns away files that are not Groundsman backups', () => {
    expect(() => parseBackup('not json')).toThrow(BackupError);
    expect(() => parseBackup('{"app":"other"}')).toThrow("isn't a Groundsman backup");
    expect(() => parseBackup(JSON.stringify({ ...makeBackup([]), version: 3 }))).toThrow(
      'newer Groundsman',
    );
    expect(() => parseBackup(JSON.stringify(makeBackup([])))).toThrow('no saves');
  });

  it('refuses a backup with a damaged save rather than restoring part of it', () => {
    const broken = { ...mine, players: [{ id: 'x' }] };
    const text = JSON.stringify(
      makeBackup([
        { save: mine, plans },
        { save: broken as never, plans },
      ]),
    );
    expect(() => parseBackup(text)).toThrow('Save 2 in this backup is damaged');
  });

  it("keeps a player's team, and leaves out one it doesn't know", () => {
    const withTeam = (team: unknown) => {
      const players = [{ ...mine.players[0], team }] as never;
      return JSON.stringify(makeBackup([{ save: { ...mine, players }, plans }]));
    };
    expect(parseBackup(withTeam('u21'))[0].save.players[0].team).toBe('u21');
    for (const team of ['first', 'u99', 21]) {
      expect(parseBackup(withTeam(team))[0].save.players[0]).toEqual(mine.players[0]);
    }
  });

  it('keeps registration rules, and refuses damaged ones', () => {
    const rules = [{ ...PRESETS[0] }];
    const text = JSON.stringify(makeBackup([{ save: { ...mine, rules }, plans }]));
    expect(parseBackup(text)[0].save.rules).toEqual(rules);
    const broken = JSON.stringify(
      makeBackup([{ save: { ...mine, rules: [{ id: 'x' }] as never }, plans }]),
    );
    expect(() => parseBackup(broken)).toThrow('damaged');
  });

  it('refuses a save with dates, formations or removed names it could not show', () => {
    const [first, ...rest] = mine.players;
    const damaged = [
      { ...mine, dataAsOf: '14/08/2026' },
      { ...mine, players: [{ ...first, contractExpires: '30/06/2028' }, ...rest] },
      { ...mine, players: [{ ...first, fm: { contractExpires: '2028-13-01' } }, ...rest] },
      { ...mine, formations: [{ id: 'x', name: 'X' }] },
      { ...mine, removed: 'Tom Ashworth' },
      { ...mine, name: 5 },
    ];
    for (const save of damaged) {
      const text = JSON.stringify(makeBackup([{ save: save as never, plans }]));
      expect(() => parseBackup(text)).toThrow('Save 1 in this backup is damaged');
    }
  });

  it('keeps own formations, removed names, edits and an empty date', () => {
    const cells = ['st-2', 'am-0', 'am-2', 'am-4', 'dm-1', 'dm-3', 'd-0', 'd-1', 'd-3', 'd-4'];
    const save = {
      ...mine,
      dataAsOf: '',
      formations: [{ id: 'own', name: 'Own', cells }],
      removed: ['Somebody Else'],
      players: [{ ...mine.players[0], fm: { contractExpires: null } }],
    };
    expect(parseBackup(JSON.stringify(makeBackup([{ save, plans }])))[0].save).toEqual(save);
  });

  it('leaves out what the screens could not show, and says so', () => {
    const [first, ...rest] = mine.players;
    const odd = {
      ...first,
      nationality: 7,
      ability: 90,
      positions: { ...first.positions, XX: 4, ST: 9 },
      potentialMax: 'high',
      squadStatus: { a: 1 },
      transferStatus: 'gone',
      askingPrice: 12,
      fm: { positions: { YY: 1 }, ability: 'x', name: 'Al Bo', wrong: 1 },
    };
    const read = (save: unknown, own: unknown = plans) =>
      parseBackup(JSON.stringify(makeBackup([{ save: save as never, plans: own as never }])))[0];

    const { save, repaired } = read({ ...mine, players: [odd, ...rest] });
    const player = save.players[0];
    expect(repaired).toBe(true);
    expect(player).toMatchObject({ name: first.name, nationality: '', ability: 5 });
    expect(Object.keys(player.positions)).not.toContain('XX');
    expect(player.positions.ST).toBeUndefined();
    for (const key of ['potentialMax', 'squadStatus', 'transferStatus', 'askingPrice'])
      expect(player).not.toHaveProperty(key);
    expect(player.fm).toEqual({ positions: {}, name: 'Al Bo' });
    expect(save.players.slice(1)).toEqual(rest);

    const deep = read(mine, { ...plans, tiers: 1e9, plans: { '433': 5, '442': { slots: {} } } });
    expect(deep).toMatchObject({ repaired: true, plans: { tiers: 5 } });
    expect(deep.plans!.plans).toEqual({ '442': { slots: {} } });
    expect(read(mine).repaired).toBeUndefined();
  });

  it('refuses ids every object already has, and squads too big to draw', () => {
    const [first, ...rest] = mine.players;
    for (const players of [
      [{ ...first, id: 'constructor' }, ...rest],
      Array.from({ length: 2001 }, (_, i) => ({ ...first, id: `p-${i}` })),
    ]) {
      const text = JSON.stringify(makeBackup([{ save: { ...mine, players }, plans }]));
      expect(() => parseBackup(text)).toThrow('damaged');
    }
  });

  it('names a save that has none after its club', () => {
    const unnamed: Partial<typeof mine> = { ...mine };
    delete unnamed.name;
    const [entry] = parseBackup(
      JSON.stringify(makeBackup([{ save: unnamed as never, plans: null }])),
    );
    expect(entry.save.name).toBe('Harrowgate Town');
  });

  it('restores a save that is already here as a copy, never over it', () => {
    const here = [{ id: mine.id, name: mine.name }];
    const twice = placeRestored(
      [
        { save: mine, plans },
        { save: mine, plans },
      ],
      here,
    );
    expect(twice.map((e) => e.save.name)).toEqual([
      'Harrowgate Town (restored)',
      'Harrowgate Town (restored 2)',
    ]);
    expect(new Set([mine.id, ...twice.map((e) => e.save.id)]).size).toBe(3);
  });

  it('keeps the id and name of a save that is not here', () => {
    const [entry] = placeRestored([{ save: mine, plans }], []);
    expect(entry.save.id).toBe(mine.id);
    expect(entry.save.name).toBe(mine.name);
  });

  it('dates the file name and names a single save after it', () => {
    const now = new Date(2026, 10, 25);
    expect(backupFileName(null, now)).toBe('groundsman-backup-2026-11-25.json');
    expect(backupFileName('Kärpät 2nd go!', now)).toBe('groundsman-karpat-2nd-go-2026-11-25.json');
  });

  it('says how long ago the last backup was', () => {
    const now = new Date(2026, 10, 25, 18);
    expect(lastBackupText(null, now)).toBe('Never backed up');
    expect(lastBackupText('2026-11-25', now)).toBe('Backed up today');
    expect(lastBackupText('2026-11-24', now)).toBe('Last backup yesterday');
    expect(lastBackupText('2026-11-13', now)).toBe('Last backup 12 days ago');
  });
});
