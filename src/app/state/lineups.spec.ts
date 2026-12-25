import { TestBed } from '@angular/core/testing';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { DepthPlan, SaveFile } from '../domain/models';
import { BackupError, makeBackup, parseBackup, placeRestored } from './backup';
import { PlanStore } from './plan-store';
import { SaveLibrary } from './save-library';
import { readPlans, StoredPlans } from './save-storage';

const mine: SaveFile = { ...FICTIONAL_SAVE, sample: undefined };
const PLANS = `groundsman.plans.${mine.id}`;
const LINEUPS = `groundsman.lineups.${mine.id}`;

/** What a browser holds after using 0.9.0: two formations, one of them arranged by hand. */
const old: StoredPlans = {
  formationId: '442',
  tiers: 4,
  plans: {
    '442': {
      formationId: '442',
      tiers: 4,
      slots: { gk: ['p02', 'p01'], stl: ['p24', '', 'p23'] },
    },
  },
};

const raw = (key: string) => JSON.parse(localStorage.getItem(key)!);

describe('Lineups', () => {
  /** Opens the app on what the browser holds, as a reload or a new tab would. */
  function load(): PlanStore {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const store = TestBed.inject(PlanStore);
    TestBed.tick();
    return store;
  }

  function seed(plans: StoredPlans | null = null): PlanStore {
    localStorage.setItem(
      'groundsman.library',
      JSON.stringify({ activeId: mine.id, ids: [mine.id], lastBackup: null }),
    );
    localStorage.setItem(`groundsman.save.${mine.id}`, JSON.stringify(mine));
    if (plans) localStorage.setItem(PLANS, JSON.stringify(plans));
    return load();
  }

  const names = (store: PlanStore) => store.lineups().map((l) => l.name);
  const slots = (store: PlanStore) => structuredClone(store.plan().slots);
  const open = (store: PlanStore, name: string) =>
    store.openLineup(store.lineups().find((l) => l.name === name)!.id);

  beforeEach(() => localStorage.clear());

  describe('saves from 0.9.0 and earlier', () => {
    it('open with the plan they had as the first lineup, stored just as before', () => {
      const before = JSON.stringify(old);
      const store = seed(old);
      expect(store.formationId()).toBe('442');
      expect(store.tiers()).toBe(4);
      expect(names(store)).toEqual(['First choice']);
      expect(store.lineupName()).toBe('');
      expect(store.plan().slots).toEqual(old.plans['442'].slots);
      expect(localStorage.getItem(PLANS)).toBe(before);
      expect(localStorage.getItem(LINEUPS)).toBeNull();
    });

    it('open from a backup, and one lineup per formation still makes a version 1 file', () => {
      const text = JSON.stringify({ ...makeBackup([{ save: mine, plans: old }]), version: 1 });
      expect(parseBackup(text)[0].plans).toEqual(old);
      expect(makeBackup(parseBackup(text)).version).toBe(1);
    });
  });

  it('starts a new lineup as a copy and leaves the first one alone', () => {
    const store = seed(old);
    const first = slots(store);
    store.addLineup('Cup team', 'copy');
    expect(store.lineupName()).toBe('Cup team');
    expect(slots(store)['gk']).toEqual(first['gk']);
    expect(slots(store)['stl']).toEqual(first['stl']);

    store.move('p03', null, 'gk', 0);
    expect(store.plan().slots['gk'][0]).toBe('p03');
    open(store, 'First choice');
    expect(store.plan().slots).toEqual(first);
    expect(store.undo()).toBeNull();
  });

  it('can start empty, which benches everyone', () => {
    const store = seed();
    store.addLineup('Youth', 'empty');
    expect(store.placedIds().size).toBe(0);
    expect(store.bench().length).toBe(mine.players.length);
    expect(store.arranged()).toBe(true);
  });

  it('keeps a copy as it was made while an untouched first lineup follows the squad', () => {
    const store = seed();
    store.addLineup('Cup team', 'copy');
    const cup = slots(store);
    store.savePlayer({
      ...mine.players[0],
      id: 'new',
      name: 'Joel Marsh',
      ability: 5,
      potential: 5,
    });
    expect(store.plan().slots).toEqual(cup);
    open(store, 'First choice');
    expect(store.plan().slots['gk'][0]).toBe('new');
  });

  it('remembers each formation’s lineups and the open one over a reload', () => {
    let store = seed(old);
    store.addLineup('Cup team', 'copy');
    store.move('p03', null, 'gk', 0);
    store.renameLineup('League cup');
    store.setFormation('4231w');
    expect(names(store)).toEqual(['First choice']);
    store.addLineup('Away', 'empty');
    open(store, 'First choice');
    TestBed.tick();

    store = load();
    expect(store.formationId()).toBe('4231w');
    expect(names(store)).toEqual(['First choice', 'Away']);
    expect(store.lineup().name).toBe('First choice');
    store.setFormation('442');
    expect(store.notice()).toBe('Formation changed to 4-4-2, League cup');
    expect(store.lineup().name).toBe('League cup');
    expect(store.plan().slots['gk'][0]).toBe('p03');
  });

  it('goes by the open lineup for flags, bench and placed players', () => {
    const store = seed(old);
    store.addLineup('Youth', 'empty');
    const empty = store.flags().filter((f) => f.kind === 'empty');
    expect(empty.length).toBe(11);
    open(store, 'First choice');
    expect(store.flags().filter((f) => f.kind === 'empty').length).toBeLessThan(11);
    expect(store.placedIds()).toContain('p24');
  });

  it('rebuilds only the open lineup', () => {
    const store = seed(old);
    store.addLineup('Cup team', 'empty');
    store.resetPlan();
    expect(store.notice()).toBe('Cup team rebuilt from the squad');
    expect(store.placedIds().size).toBeGreaterThan(10);
    store.undo()!();
    expect(store.placedIds().size).toBe(0);
    open(store, 'First choice');
    expect(store.plan().slots).toEqual(old.plans['442'].slots);
  });

  describe('deleting', () => {
    it('opens the lineup before it, and undo brings it back open', () => {
      const store = seed(old);
      store.addLineup('Cup team', 'copy');
      store.move('p03', null, 'gk', 0);
      const cup = slots(store);
      store.deleteLineup();
      expect(names(store)).toEqual(['First choice']);
      expect(store.plan().slots).toEqual(old.plans['442'].slots);
      TestBed.tick();
      expect(localStorage.getItem(LINEUPS)).toBeNull();

      store.undo()!();
      expect(store.lineup().name).toBe('Cup team');
      expect(store.plan().slots).toEqual(cup);
    });

    it('works on the first lineup too, but never on the last one left', () => {
      let store = seed(old);
      store.addLineup('Cup team', 'empty');
      open(store, 'First choice');
      store.deleteLineup();
      expect(names(store)).toEqual(['Cup team']);
      store.deleteLineup();
      expect(names(store)).toEqual(['Cup team']);
      TestBed.tick();
      store = load();
      expect(names(store)).toEqual(['Cup team']);
      expect(store.placedIds().size).toBe(0);
    });
  });

  describe('the shared squad', () => {
    let store: PlanStore;
    /** Every lineup's places for a player, across all formations. */
    const places = (id: string) =>
      Object.values(store.entry().plans.plans).flatMap((p: DepthPlan) =>
        Object.values(p.slots).filter((ids) => ids.includes(id)),
      ).length;

    beforeEach(() => {
      store = seed(old);
      store.addLineup('Cup team', 'copy');
      store.addLineup('Europe', 'copy');
      open(store, 'First choice');
    });

    it('takes a removed player out of every lineup, and undo puts them all back', () => {
      const before = store.entry().plans;
      expect(places('p24')).toBe(3);
      store.removePlayer('p24');
      expect(places('p24')).toBe(0);
      store.undo()!();
      expect(store.entry().plans).toEqual(before);
    });

    it('takes leavers out of every lineup on a re-import and keeps the rest', () => {
      const stays = places('p23');
      const next = { ...mine, players: mine.players.filter((p) => p.id !== 'p24') };
      store.applyImport(next, ['p24'], false);
      expect(places('p24')).toBe(0);
      expect(places('p23')).toBe(stays);
      expect(names(store)).toEqual(['First choice', 'Cup team', 'Europe']);
    });

    it('keeps a target’s places in every lineup when they sign, and none once taken off', () => {
      const target = store.shortlist()[0].id;
      store.addTo(target, 'gk', 1);
      open(store, 'Cup team');
      store.addTo(target, 'gk', 0);
      store.signTarget(target, '2030-06-30');
      expect(places(target)).toBe(2);
      store.undo()!();
      store.removeTarget(target);
      expect(places(target)).toBe(0);
    });

    it('cuts only the open lineup to a lower depth, says so, and undo restores it', () => {
      const before = store.entry().plans;
      store.setTiers(2);
      expect(store.plan().slots['stl']).toEqual(['p24', 'p23']);
      expect(store.notice()).toContain('Cup team, Europe keep everyone');
      open(store, 'Cup team');
      expect(store.plan().slots['stl']).toEqual(['p24', '', 'p23']);

      open(store, 'First choice');
      store.setTiers(4);
      store.move('p03', null, 'stl', 2);
      store.setTiers(2);
      store.undo()!();
      expect(store.plan().slots['stl']).toHaveLength(3);
      expect(store.entry().plans.lineups).toEqual(before.lineups);
    });

    it('starts a new save with no lineups, and finds them again on the way back', () => {
      TestBed.tick();
      store.applyImport({ ...mine, id: 'other', name: 'Other' }, [], true);
      TestBed.tick();
      expect(names(store)).toEqual(['First choice']);
      store.switchTo(mine.id);
      expect(names(store)).toEqual(['First choice', 'Cup team', 'Europe']);
      store.deleteSave(mine.id);
      TestBed.tick();
      expect(localStorage.getItem(LINEUPS)).toBeNull();
    });
  });

  describe('custom formations', () => {
    const cells = ['st-2', 'am-0', 'am-2', 'am-4', 'dm-1', 'dm-3', 'd-0', 'd-1', 'd-3', 'd-4'];
    let store: PlanStore;

    beforeEach(() => {
      store = seed();
      store.saveFormation({ id: 'custom-1', name: 'Mine', cells });
      store.addTo('p24', 'st-2', 0);
      store.addLineup('Cup team', 'copy');
    });

    it('benches players in dropped places in every lineup, with an undo', () => {
      const before = store.entry();
      const moved = cells.map((c) => (c === 'st-2' ? 'st-1' : c));
      store.saveFormation({ id: 'custom-1', name: 'Mine', cells: moved });
      for (const l of store.lineups()) {
        store.openLineup(l.id);
        expect(Object.keys(store.plan().slots)).not.toContain('st-2');
      }
      store.saveFormation({ id: 'custom-1', name: 'Mine', cells });
      expect(store.undo()).toBeNull();
      expect(before.plans.plans['custom-1'].slots['st-2'][0]).toBe('p24');
    });

    it('takes back an edit in one go', () => {
      const before = store.entry();
      const moved = cells.map((c) => (c === 'st-2' ? 'st-1' : c));
      store.saveFormation({ id: 'custom-1', name: 'Mine', cells: moved });
      expect(store.notice()).toContain('in 2 of its 2 lineups');
      store.undo()!();
      expect(store.entry()).toEqual(before);
    });

    it('deletes its lineups with it, and undo brings them back', () => {
      const before = store.entry();
      store.deleteFormation('custom-1');
      expect(store.notice()).toBe('Mine and its 2 lineups deleted');
      expect(store.entry().plans.lineups).toBeUndefined();
      expect(store.entry().plans.plans).toEqual({});
      store.undo()!();
      expect(store.entry()).toEqual(before);
    });
  });

  describe('backup', () => {
    it('carries every lineup and the open ones there and back', () => {
      const store = seed(old);
      store.addLineup('Cup team', 'copy');
      store.move('p03', null, 'gk', 0);
      const file = makeBackup([store.entry()]);
      expect(file.version).toBe(2);
      const placed = placeRestored(parseBackup(JSON.stringify(file)), [
        { id: mine.id, name: mine.name },
      ]);
      TestBed.inject(SaveLibrary).add(placed);
      store.deleteLineup();
      store.switchTo(placed[0].save.id);
      expect(names(store)).toEqual(['First choice', 'Cup team']);
      expect(store.lineup().name).toBe('Cup team');
      expect(store.plan().slots['gk'][0]).toBe('p03');
    });

    it('drops lineups it can’t read and keeps the others', () => {
      const plan = { formationId: '442', tiers: 3, slots: { gk: ['p01'] } };
      const plans = {
        ...old,
        plans: { ...old.plans, 'lineup-a': plan, 'lineup-b': { slots: { gk: 'p01' } } },
        lineups: {
          '442': {
            open: 'gone',
            list: [{ id: '442', name: 'A' }, { id: 'lineup-a', name: 'B' }, 7, { id: 'x' }],
          },
          '433': 'nonsense',
        },
      };
      const file = { ...makeBackup([]), version: 2, saves: [{ save: mine, plans }] };
      expect(parseBackup(JSON.stringify(file))[0].plans).toEqual({
        ...old,
        plans: { ...old.plans, 'lineup-a': plan },
        lineups: {
          '442': {
            open: '442',
            list: [
              { id: '442', name: 'A' },
              { id: 'lineup-a', name: 'B' },
            ],
          },
        },
      });
    });

    it('still refuses a file from a version after this one', () => {
      const file = { ...makeBackup([{ save: mine, plans: null }]), version: 3 };
      expect(() => parseBackup(JSON.stringify(file))).toThrow(BackupError);
    });
  });

  describe('other tabs', () => {
    it('survive a tab on 0.9.0 writing the save', () => {
      let store = seed(old);
      store.addLineup('Cup team', 'copy');
      store.move('p03', null, 'gk', 0);
      TestBed.tick();
      const lineups = localStorage.getItem(LINEUPS);
      // What 0.9.0 stores after any change: only the fields it knows.
      const theirs = structuredClone(old);
      theirs.plans['442'].slots['gk'] = ['p01'];
      localStorage.setItem(PLANS, JSON.stringify(theirs));
      expect(localStorage.getItem(LINEUPS)).toBe(lineups);

      store = load();
      expect(store.lineup().name).toBe('Cup team');
      expect(store.plan().slots['gk'][0]).toBe('p03');
      open(store, 'First choice');
      expect(store.plan().slots['gk']).toEqual(['p01']);
    });

    it('keeps the first lineup where 0.9.0 looks for it, whichever is open', () => {
      const store = seed(old);
      store.addLineup('Cup team', 'empty');
      TestBed.tick();
      expect(raw(PLANS)).toEqual(old);
    });

    it('keeps a lineup added in another tab when this one saves', () => {
      const here = seed(old);
      here.addLineup('Europe', 'empty');
      TestBed.tick();
      // The other tab: reads what's stored, adds a lineup, and stores it.
      const theirs = readPlans(mine.id)!;
      theirs.lineups!['442'].list.push({ id: 'lineup-theirs', name: 'Cup team' });
      theirs.plans['lineup-theirs'] = old.plans['442'];
      TestBed.inject(SaveLibrary).putPlans(mine.id, theirs);

      here.renameLineup('Europa');
      here.addTo('p01', 'gk');
      TestBed.tick();
      const store = load();
      expect(names(store)).toEqual(['First choice', 'Europa', 'Cup team']);
      open(store, 'Cup team');
      expect(store.plan().slots['gk']).toEqual(['p02', 'p01']);
      store.deleteLineup();
      TestBed.tick();
      expect(names(load())).toEqual(['First choice', 'Europa']);
    });
  });
});
