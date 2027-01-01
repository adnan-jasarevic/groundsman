import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { recordEdit, recordName } from '../domain/manual-edits';
import { Player, SaveFile } from '../domain/models';
import { nextSeason } from '../domain/new-season';
import { signed } from '../domain/signed';
import { makeBackup, parseBackup } from '../state/backup';
import { planImport } from './import-plan';
import { ImportedTarget } from './parse-shortlist';
import { ImportIssue } from './parse-squad';
import { planShortlist } from './shortlist-plan';

const row = (over: Partial<ImportedTarget> = {}): ImportedTarget => ({
  name: 'Milo Verhage',
  age: 22,
  positions: { DC: 4, DR: 3 },
  nationality: 'NED',
  ability: { min: 3, max: 3 },
  potential: { min: 3.5, max: 4.5 },
  contractExpires: '2028-06-30',
  club: 'FC Oosterdam',
  askingPrice: '€4M',
  wage: '€12K p/w',
  ...over,
});

const target = (over: Partial<Player> = {}): Player => ({
  id: 't-milo',
  name: 'Milo Verhage',
  age: 22,
  nationality: 'NED',
  positions: { DC: 4, DR: 3 },
  ability: 3,
  potential: 3.5,
  potentialMax: 4.5,
  target: true,
  club: 'FC Oosterdam',
  clubContract: '2028-06-30',
  askingPrice: '€4M',
  wage: '€12K p/w',
  ...over,
});

const save = (shortlist: Player[], over: Partial<SaveFile> = {}): SaveFile => ({
  ...FICTIONAL_SAVE,
  sample: false,
  shortlist,
  ...over,
});

const skippedRow = (player: string): ImportIssue => ({
  row: 1,
  player,
  column: 'age',
  message: 'x',
  skipped: true,
});

const names = (players: Player[]) => players.map((p) => p.name);
const unchanged = { rules: [], removed: ['Old Hand'], currentSeason: 2026 };

describe('planShortlist', () => {
  it('adds a new target with their contract as the one with their club', () => {
    const { arriving, shortlist } = planShortlist([row()], save([]));
    expect(arriving).toEqual([target({ id: 'milo-verhage', imported: true })]);
    expect(shortlist).toEqual(arriving);
    expect(arriving[0]).not.toHaveProperty('contractExpires');
  });

  it("leaves out what only counts at the target's own club", () => {
    const theirs = {
      squadStatus: 'Star Player',
      info: 'Lst',
      homegrown: 'club',
      transferStatus: 'transfer-listed',
    } as const;
    const fresh = planShortlist([row(theirs)], save([])).shortlist[0];
    const known = planShortlist([row(theirs)], save([target()])).shortlist[0];
    for (const key of Object.keys(theirs)) {
      expect(fresh).not.toHaveProperty(key);
      expect(known).not.toHaveProperty(key);
    }
  });

  it('updates a target from FM, lists what changed and keeps what the user wrote', () => {
    const mine = { known: 'Milo', priority: 'high', note: 'Quick' } as const;
    const { staying, shortlist } = planShortlist(
      [
        row({
          age: 23,
          positions: { DC: 4 },
          nationality: 'BEL',
          ability: { min: 3.5, max: 3.5 },
          potential: { min: 4, max: 4 },
          contractExpires: '2030-06-30',
          club: 'Sporting Kerk',
          askingPrice: '€9M',
          wage: '€20K p/w',
        }),
      ],
      save([target({ ...mine, imported: true })]),
    );
    expect(shortlist[0]).toEqual({
      ...target({ ...mine, imported: true }),
      age: 23,
      positions: { DC: 4 },
      nationality: 'BEL',
      ability: 3.5,
      potential: 4,
      potentialMax: undefined,
      clubContract: '2030-06-30',
      club: 'Sporting Kerk',
      askingPrice: '€9M',
      wage: '€20K p/w',
    });
    expect(staying[0].changes).toEqual([
      { label: 'Club', from: 'FC Oosterdam', to: 'Sporting Kerk' },
      { label: 'Contract', from: '30 Jun 2028', to: '30 Jun 2030' },
      { label: 'Asking price', from: '€4M', to: '€9M' },
      { label: 'Wage', from: '€12K p/w', to: '€20K p/w' },
      { label: 'Age', from: '22', to: '23' },
      { label: 'Nation', from: 'NED', to: 'BEL' },
      { label: 'Ability', from: '3.0', to: '3.5' },
      { label: 'Potential', from: '3.5–4.5', to: '4.0' },
      { label: 'Positions', from: 'D (C), D (R)', to: 'D (C)' },
    ]);
  });

  it('takes the club and contract off a target who is a free agent now, and only then', () => {
    const before = save([target({ imported: true })]);
    const free = row({ club: undefined, contractExpires: undefined, freeAgent: true });
    const { staying, shortlist } = planShortlist([free], before);
    expect(shortlist[0]).not.toHaveProperty('club');
    expect(shortlist[0]).not.toHaveProperty('clubContract');
    expect(staying[0].changes).toEqual([
      { label: 'Club', from: 'FC Oosterdam', to: 'none' },
      { label: 'Contract', from: '30 Jun 2028', to: 'none' },
    ]);
    const gap = row({ club: undefined, contractExpires: undefined });
    expect(planShortlist([gap], before).shortlist).toEqual(before.shortlist);
  });

  it('has no changes to list for a target the file agrees with', () => {
    const before = save([target({ imported: true })]);
    const { staying, shortlist } = planShortlist([row()], before);
    expect(staying[0].changes).toEqual([]);
    expect(shortlist).toEqual(before.shortlist);
  });

  it('keeps a target who is missing from the file, unless the user ticked them', () => {
    const gone = target({ id: 'a', name: 'Abel Roos', imported: true });
    const stays = target({ id: 'b', name: 'Bram Kuil', imported: true });
    const before = save([gone, stays]);
    const kept = planShortlist([row()], before);
    expect(names(kept.missing)).toEqual(['Abel Roos', 'Bram Kuil']);
    expect(names(kept.shortlist)).toEqual(['Abel Roos', 'Bram Kuil', 'Milo Verhage']);
    const ticked = planShortlist([row()], before, [], { remove: new Set(['a']) });
    expect(names(ticked.missing)).toEqual(['Abel Roos', 'Bram Kuil']);
    expect(names(ticked.shortlist)).toEqual(['Bram Kuil', 'Milo Verhage']);
  });

  it('only takes off missing targets, whatever else is ticked', () => {
    const before = save([
      target({ imported: true }),
      target({ id: 'typed', name: 'Typed In' }),
      target({ id: 'unread', name: 'Not Read', imported: true }),
    ]);
    const remove = new Set(['t-milo', 'typed', 'unread']);
    const { shortlist } = planShortlist([row()], before, [skippedRow('Not Read')], { remove });
    expect(shortlist.map((t) => t.id)).toEqual(['t-milo', 'typed', 'unread']);
  });

  it('keeps a target added by hand who is not in the file, and says so', () => {
    const typed = target({ id: 'typed', name: 'Typed In' });
    const preview = planShortlist([row()], save([typed]));
    expect(preview.addedKept).toEqual([typed]);
    expect(preview.missing).toEqual([]);
    expect(preview.shortlist[0]).toBe(typed);
  });

  it('updates a target added by hand, who keeps their id and still counts as added by hand', () => {
    const typed = target({ id: 'typed', name: 'joao  nunes', club: undefined, wage: undefined });
    const first = planShortlist([row({ name: 'João Nunes' })], save([typed]));
    expect(first.arriving).toEqual([]);
    expect(first.shortlist).toMatchObject([
      { id: 'typed', club: 'FC Oosterdam', wage: '€12K p/w' },
    ]);
    const next = planShortlist([row()], save(first.shortlist));
    expect(next.missing).toEqual([]);
    expect(next.addedKept.map((t) => t.id)).toEqual(['typed']);
  });

  it('keeps stars and everything else the file has nothing on', () => {
    const before = target({ ability: 4, potential: 4.5, potentialMax: 5 });
    const bare: ImportedTarget = { name: before.name, age: 22, positions: { DC: 3, DR: 3 } };
    const { shortlist, staying } = planShortlist([bare], save([before]));
    expect(shortlist).toEqual([before]);
    expect(staying[0].changes).toEqual([]);
    const blank = { ...bare, club: ' ', askingPrice: '', wage: '' };
    expect(planShortlist([blank], save([before])).shortlist).toEqual([before]);
  });

  it('keeps the stored value where the file has one that could not be read', () => {
    const before = target({ positions: { DC: 4, DR: 2 } });
    const unread = row({
      positions: { ST: 3 },
      ability: undefined,
      contractExpires: undefined,
      unread: ['position', 'ability', 'contractExpires'],
    });
    expect(planShortlist([unread], save([before])).shortlist).toEqual([before]);
  });

  it('keeps a target whose row was skipped, without calling them missing', () => {
    const before = target({ imported: true });
    const { missing, staying } = planShortlist([], save([before]), [skippedRow('Milo Verhage')]);
    expect(missing).toEqual([]);
    expect(staying).toEqual([{ player: before, changes: [], unread: true }]);
  });

  it('does not take someone else with the same name for the target', () => {
    for (const other of [{ age: 31 }, { positions: { ST: 4 } }] as const) {
      const old = target({ imported: true, note: 'Mine' });
      const preview = planShortlist([row(other)], save([old]));
      expect(preview.missing).toEqual([old]);
      expect(preview.staying).toEqual([]);
      expect(preview.shortlist).toHaveLength(2);
      expect(preview.shortlist[1]).not.toHaveProperty('note');
      expect(preview.shortlist[1].id).not.toBe(old.id);
    }
  });

  it('keeps two rows with the same name apart, in this import and the next', () => {
    const rows = [row(), row({ age: 23, club: 'Sporting Kerk' })];
    const first = planShortlist(rows, save([]));
    expect(first.shortlist.map((t) => t.id)).toEqual(['milo-verhage', 'milo-verhage-2']);
    const [a, b] = first.shortlist;
    const noted = [
      { ...a, note: 'first' },
      { ...b, note: 'second' },
    ];
    // A birthday each: the one who is 23 now is not the one who was 23 before.
    const older = rows.map((r) => ({ ...r, age: r.age + 1 })).reverse();
    const next = planShortlist(older, save(noted));
    expect(next.arriving).toEqual([]);
    expect(next.shortlist).toMatchObject([
      { age: 23, club: 'FC Oosterdam', note: 'first' },
      { age: 24, club: 'Sporting Kerk', note: 'second' },
    ]);
  });

  it('tells namesakes who are alike apart by their club', () => {
    const before = [target({ id: 'a', club: 'Sporting Kerk' }), target({ id: 'b' })];
    const { shortlist } = planShortlist([row({ wage: '€30K p/w' })], save(before));
    expect(shortlist).toMatchObject([
      { id: 'a', wage: '€12K p/w' },
      { id: 'b', wage: '€30K p/w' },
    ]);
  });

  it('lists a player of the club instead of adding them as a target', () => {
    const player = FICTIONAL_SAVE.players.find((p) => p.name === 'Tom Ashworth')!;
    const theirs = row({ name: player.name, age: player.age, positions: player.positions });
    const preview = planShortlist([theirs, row()], save([]));
    expect(preview.atClub).toEqual([{ row: theirs, player }]);
    expect(names(preview.shortlist)).toEqual(['Milo Verhage']);
    // Someone else with that name is a target like any other.
    const other = planShortlist([{ ...theirs, age: player.age + 9 }], save([]));
    expect(other.atClub).toEqual([]);
    expect(other.arriving).toHaveLength(1);
  });

  it('leaves the save itself alone', () => {
    const before = save([target()], unchanged);
    const copy = structuredClone(before);
    planShortlist([row({ age: 23 }), row({ name: 'Old Hand' })], before);
    expect(before).toEqual(copy);
  });

  it('says when there are more targets than a backup takes', () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => row({ name: `Target ${i}` }));
    expect(planShortlist(rows(2000), save([])).tooMany).toBe(false);
    expect(planShortlist(rows(2001), save([])).tooMany).toBe(true);
  });
});

describe('an imported target', () => {
  const imported = planShortlist([row()], save([])).shortlist;

  it('comes back from a backup as it was, also a season later', () => {
    const mine = nextSeason(save(imported)).save;
    const [entry] = parseBackup(JSON.stringify(makeBackup([{ save: mine, plans: null }])));
    expect(entry.save.shortlist).toEqual(mine.shortlist);
    expect(entry.save.shortlist[0].imported).toBe(true);
    expect(entry.repaired).toBeUndefined();
  });

  it('loses a damaged mark in a backup, and nothing else', () => {
    const damaged = [{ ...imported[0], imported: 'yes' as unknown as boolean }];
    const [entry] = parseBackup(JSON.stringify(makeBackup([{ save: save(damaged), plans: null }])));
    expect(entry.save.shortlist).toEqual([{ ...imported[0], imported: undefined }]);
  });

  it('is a plain squad player once signed, whom both imports know', () => {
    const player: Player = { ...signed(imported[0]), added: true, contractExpires: '2031-06-30' };
    expect(player).not.toHaveProperty('imported');
    const mine = save([], { players: [player] });
    const squad = planImport([row({ contractExpires: '2031-06-30' })], mine);
    expect(squad.staying[0].player.id).toBe(player.id);
    expect(squad.arriving).toEqual([]);
    const again = planShortlist([row()], mine);
    expect(again.atClub[0].player).toBe(player);
    expect(again.shortlist).toEqual([]);
  });

  it('joins the squad through a squad import, without the mark', () => {
    const preview = planImport([row({ contractExpires: '2031-06-30' })], save(imported));
    expect(preview.shortlist).toEqual([]);
    expect(preview.arriving[0].id).toBe(imported[0].id);
    expect(preview.arriving[0]).not.toHaveProperty('imported');
  });

  describe('the user renamed', () => {
    const fm = { name: 'Milo Verhage' };
    const renamed = recordName(imported[0], { ...imported[0], name: 'Big Milo', note: 'Watch' });

    it('is updated by the next shortlist, under the name the user gave them', () => {
      const preview = planShortlist([row({ age: 23, wage: '€15K p/w' })], save([renamed]));
      expect(preview.arriving).toEqual([]);
      expect(preview.missing).toEqual([]);
      expect(preview.staying[0].changes.map((c) => c.label)).toEqual(['Wage', 'Age']);
      expect(preview.shortlist).toEqual([{ ...renamed, age: 23, wage: '€15K p/w' }]);
      expect(preview.shortlist[0]).toMatchObject({ name: 'Big Milo', note: 'Watch', fm });
    });

    it('stays as they were when their row was skipped', () => {
      const preview = planShortlist([], save([renamed]), [skippedRow('Milo Verhage')]);
      expect(preview.missing).toEqual([]);
      expect(preview.staying).toEqual([{ player: renamed, changes: [], unread: true }]);
    });

    it('comes back from a backup as they were', () => {
      const mine = save([renamed]);
      const [entry] = parseBackup(JSON.stringify(makeBackup([{ save: mine, plans: null }])));
      expect(entry.save.shortlist).toEqual([renamed]);
      expect(entry.repaired).toBeUndefined();
    });

    it('joins through a squad import, which keeps their name as any edit', () => {
      const preview = planImport([row()], save([renamed]));
      expect(preview.shortlist).toEqual([]);
      expect(preview.arriving).toHaveLength(1);
      expect(preview.arriving[0]).toMatchObject({ id: renamed.id, name: 'Big Milo', fm });
      const useFm = new Set([preview.edits[0].key]);
      const [theirs] = planImport([row()], save([renamed]), [], {
        useFm,
        bringBack: new Set(),
      }).arriving;
      expect(theirs.name).toBe('Milo Verhage');
      expect(theirs.fm).toBeUndefined();
    });

    it('is still known to both imports once signed, also after another edit', () => {
      const player: Player = { ...signed(renamed), added: true };
      const edited = recordEdit(player, { ...player, age: 23 });
      const mine = save([], { players: [edited] });
      expect(planShortlist([row()], mine).atClub[0].player).toBe(edited);
      const squad = planImport([row()], mine);
      expect(squad.arriving).toEqual([]);
      expect(squad.staying[0].player).toMatchObject({ id: player.id, name: 'Big Milo', fm });
    });
  });
});
