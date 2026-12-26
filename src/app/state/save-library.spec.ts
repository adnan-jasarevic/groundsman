import { TestBed } from '@angular/core/testing';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { SaveFile } from '../domain/models';
import { forgetRefused } from './browser-storage';
import { PlanStore, SAVE } from './plan-store';
import { SaveLibrary } from './save-library';
import { readLibrary, readPlans, readSave, suggestName } from './save-storage';

const mine: SaveFile = { ...FICTIONAL_SAVE, sample: undefined };
const other: SaveFile = { ...mine, id: 'other', name: 'Harrowgate 2nd go' };

describe('saves in this browser', () => {
  beforeEach(() => {
    localStorage.clear();
    forgetRefused();
  });

  it('moves a squad stored before several saves into the list, keeping its plans', () => {
    const legacy = { ...mine, id: 'squad' } as Partial<SaveFile>;
    delete legacy.name;
    localStorage.setItem('groundsman.save', JSON.stringify(legacy));
    localStorage.setItem(
      'groundsman.plans.squad',
      JSON.stringify({ formationId: '442', tiers: 4, plans: {} }),
    );

    expect(readLibrary()).toEqual({ activeId: 'squad', ids: ['squad'], lastBackup: null });
    expect(readSave('squad')?.name).toBe('Harrowgate Town');
    expect(readPlans('squad')?.tiers).toBe(4);
    expect(localStorage.getItem('groundsman.save')).toBeNull();
  });

  it('opens without the saves it cannot read, and keeps the others', () => {
    localStorage.setItem('groundsman.save.good', JSON.stringify({ ...mine, id: 'good' }));
    localStorage.setItem('groundsman.save.broken', '{}');
    const lists = ['{}', '[]', '"x"', '{"ids":["broken","good"],"activeId":"broken"}'];
    // Not JSON at all, cut short, or empty.
    lists.push('x', '{"ids":["good"', 'null', '');
    for (const junk of lists) {
      localStorage.setItem('groundsman.library', junk);
      expect(readLibrary(), junk).toEqual({ activeId: 'good', ids: ['good'], lastBackup: null });
    }
  });

  it('starts from the squad when the stored plans are damaged', () => {
    for (const junk of ['{}', '{"formationId":"433","tiers":3}', '{"tiers":3,"plans":{}}']) {
      localStorage.setItem('groundsman.plans.x', junk);
      expect(readPlans('x')).toBeNull();
    }
  });

  it('leaves out only the plan it cannot read', () => {
    const good = { slots: { st: ['p24'] } };
    for (const bad of [{}, { slots: { st: 5 } }, { slots: { st: [5] } }]) {
      const stored = { formationId: '433', tiers: 3, plans: { '433': bad, '442': good } };
      localStorage.setItem('groundsman.plans.x', JSON.stringify(stored));
      expect(readPlans('x')?.plans).toEqual({ '442': good });
    }
  });

  it('keeps the depth to what the planner can draw', () => {
    for (const [tiers, read] of [
      [1e9, 5],
      [0, 2],
      [-4, 2],
      [3.4, 3],
      [4, 4],
    ]) {
      localStorage.setItem(
        'groundsman.plans.x',
        JSON.stringify({ formationId: '433', tiers, plans: {} }),
      );
      expect(readPlans('x')?.tiers).toBe(read);
    }
  });

  it('finds saves the list is missing for', () => {
    localStorage.setItem('groundsman.save.good', JSON.stringify({ ...mine, id: 'good' }));
    expect(readLibrary()).toMatchObject({ activeId: 'good', ids: ['good'] });
  });

  it('suggests a name from the club that no save uses yet', () => {
    expect(suggestName('Harju', [])).toBe('Harju');
    expect(suggestName('Harju', ['harju', 'Harju 2'])).toBe('Harju 3');
  });

  describe('with the planner', () => {
    let store: PlanStore;
    let library: SaveLibrary;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [{ provide: SAVE, useValue: null }] });
      library = TestBed.inject(SaveLibrary);
      store = TestBed.inject(PlanStore);
      store.applyImport(mine, [], true);
      TestBed.tick();
    });

    it('keeps each save to its own depth chart when switching', () => {
      store.move('p24', null, 'st', 0);
      TestBed.tick();
      store.applyImport(other, [], true);
      TestBed.tick();
      expect(store.save().name).toBe('Harrowgate 2nd go');
      expect(store.plan().slots['st'][0]).not.toBe('p24');

      store.switchTo(mine.id);
      expect(store.plan().slots['st'][0]).toBe('p24');
      expect(store.notice()).toBe('Switched to Harrowgate Town');
      expect(library.activeId()).toBe(mine.id);
      expect(library.saves().map((s) => s.name)).toEqual(['Harrowgate Town', 'Harrowgate 2nd go']);
    });

    it('renames a save without touching its club', () => {
      store.rename(mine.id, '  Long game  ');
      expect(store.save().name).toBe('Long game');
      expect(store.save().club).toBe('Harrowgate Town');
      expect(readSave(mine.id)?.name).toBe('Long game');
    });

    it('keeps the new name when an earlier change can no longer be undone', () => {
      store.removePlayer('p01');
      store.rename(mine.id, 'Long game');
      store.undo()?.();
      expect(store.save().name).toBe('Long game');
    });

    it('opens on a formation there is when the stored one was deleted', () => {
      const plans = { formationId: 'own-gone', tiers: 3, plans: {} };
      library.add([{ save: other, plans }]);
      store.switchTo(other.id);
      expect(store.formationId()).toBe('4231w');
      expect(store.formation().id).toBe('4231w');
    });

    it('can still be opened when the site data was cleared with the planner open', () => {
      localStorage.clear();
      store.savePlayer({ ...mine.players[0], id: 'new', name: 'Marek Sild' });
      TestBed.tick();
      expect(localStorage.getItem('groundsman.library')).toContain(mine.id);
      localStorage.clear();
      store.move('p24', null, 'st', 0);
      TestBed.tick();
      expect(readLibrary()).toMatchObject({ activeId: mine.id, ids: [mine.id] });
      expect(readSave(mine.id)?.players.map((p) => p.id)).toContain('new');
    });

    it('opens the next save after deleting the open one, and none after the last', () => {
      store.applyImport(other, [], true);
      store.deleteSave(other.id);
      expect(store.save().id).toBe(mine.id);
      expect(readSave(other.id)).toBeNull();

      store.deleteSave(mine.id);
      expect(store.hasSave()).toBe(false);
      expect(library.saves()).toEqual([]);
    });

    it('records the day of the last full backup', () => {
      expect(library.lastBackup()).toBeNull();
      library.markBackedUp(new Date(2026, 10, 25));
      expect(readLibrary().lastBackup).toBe('2026-11-25');
    });
  });
});

describe('saves the browser will not store', () => {
  const setItem = Storage.prototype.setItem;
  let store: PlanStore;
  let library: SaveLibrary;

  /** From now on the browser takes no more than this many characters on top of what it has. */
  function leaveRoom(room: number): void {
    const size = (skip?: string) =>
      Object.entries({ ...localStorage })
        .filter(([key]) => key !== skip)
        .reduce((n, [key, value]) => n + key.length + String(value).length, 0);
    const limit = size() + room;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (size(key) + key.length + value.length > limit)
        throw new DOMException('Full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
  }

  function block(): void {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
  }

  /** Adds someone to the open save, as the edit sheet does. */
  function add(id: string): void {
    store.savePlayer({ ...mine.players[0], id, name: `Player ${id}` });
    TestBed.tick();
  }

  const stored = (id: string) =>
    (
      JSON.parse(localStorage.getItem(`groundsman.save.${id}`) ?? 'null') as SaveFile | null
    )?.players.map((p) => p.id);
  const inBackup = (id: string) => store.entries().find((e) => e.save.id === id)?.save;

  beforeEach(() => {
    localStorage.clear();
    forgetRefused();
    TestBed.configureTestingModule({ providers: [{ provide: SAVE, useValue: null }] });
    library = TestBed.inject(SaveLibrary);
    store = TestBed.inject(PlanStore);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    forgetRefused();
  });

  describe('because it is full', () => {
    beforeEach(() => {
      store.applyImport(other, [], true);
      TestBed.tick();
      store.applyImport(mine, [], true);
      TestBed.tick();
      leaveRoom(60);
      add('new');
    });

    it('keeps saying so after a smaller write went through', () => {
      expect(stored(mine.id)).not.toContain('new');
      expect(library.problem()).toBe('full');
      store.move('p24', null, 'st', 0);
      TestBed.tick();
      expect(library.problem()).toBe('full');
    });

    it('stores them once a save is deleted to make room, and only then stops saying so', () => {
      store.deleteSave(other.id);
      expect(stored(mine.id)).toContain('new');
      expect(library.problem()).toBeNull();
    });

    it('keeps them when the save is renamed', () => {
      store.rename(mine.id, 'Long game');
      expect(store.save().name).toBe('Long game');
      expect(store.byId().has('new')).toBe(true);
      expect(library.problem()).toBe('full');
    });

    it('keeps them when another save is opened, also in a backup and the size', () => {
      const bytes = library.bytes();
      store.switchTo(other.id);
      TestBed.tick();
      expect(inBackup(mine.id)?.players.map((p) => p.id)).toContain('new');
      expect(library.problem()).toBe('full');
      expect(library.bytes()).toBeGreaterThan(
        localStorage.getItem('groundsman.save.other')!.length * 4,
      );
      expect(library.bytes()).toBeGreaterThanOrEqual(bytes - 200);
      store.switchTo(mine.id);
      expect(store.byId().has('new')).toBe(true);
    });

    it('keeps them when another tab stored something newer, whatever is done here', () => {
      const newer = JSON.stringify({ ...mine, players: mine.players.slice(0, 5) });
      setItem.call(localStorage, `groundsman.save.${mine.id}`, newer);
      store.rename(mine.id, 'Long');
      expect(store.byId().has('new')).toBe(true);
      const newest = JSON.stringify({ ...mine, players: mine.players.slice(0, 4) });
      setItem.call(localStorage, `groundsman.save.${mine.id}`, newest);
      store.switchTo(other.id);
      TestBed.tick();
      store.switchTo(mine.id);
      expect(store.byId().has('new')).toBe(true);
    });

    it('opens a restored save there was no room for', () => {
      const third = { ...mine, id: 'third', name: 'Third' };
      expect(library.add([{ save: third, plans: null }])).toBe(false);
      store.switchTo('third');
      expect(store.save().name).toBe('Third');
    });

    it('does not put them over what another tab stored since', () => {
      const newer = { ...mine, players: mine.players.slice(0, 5) };
      setItem.call(localStorage, `groundsman.save.${mine.id}`, JSON.stringify(newer));
      store.deleteSave(other.id);
      expect(stored(mine.id)).toHaveLength(5);
      expect(library.problem()).toBe('full');
      // Still on screen here, so a backup holds them.
      expect(inBackup(mine.id)?.players.map((p) => p.id)).toContain('new');
    });

    it('does not bring back a save another tab deleted', () => {
      localStorage.removeItem(`groundsman.save.${mine.id}`);
      store.deleteSave(other.id);
      expect(stored(mine.id)).toBeUndefined();
      expect(readSave(mine.id)).toBeNull();
    });

    it('does not bring back a save deleted here', () => {
      store.deleteSave(mine.id);
      TestBed.tick();
      expect(store.save().id).toBe(other.id);
      expect(Object.keys(localStorage).filter((key) => key.includes(mine.id))).toEqual([]);
      expect(library.problem()).toBeNull();
    });
  });

  describe('because it is blocked', () => {
    beforeEach(() => {
      block();
      store.startByHand({ ...mine, players: [] });
      add('one');
      store.startByHand({ ...other, players: [] });
      add('two');
    });

    it('opens, renames and backs up every save while the tab is open', () => {
      expect(library.problem()).toBe('unavailable');
      store.switchTo(mine.id);
      expect(store.save().players.map((p) => p.id)).toEqual(['one']);
      store.rename(other.id, 'Second');
      expect(library.saves().map((s) => s.name)).toEqual([mine.name, 'Second']);
      expect(store.entries().map((e) => [e.save.name, e.save.players[0].id])).toEqual([
        [mine.name, 'one'],
        ['Second', 'two'],
      ]);
      expect(library.bytes()).toBeGreaterThan(0);
    });

    it('opens the other save after deleting the open one', () => {
      store.deleteSave(other.id);
      expect(store.save().id).toBe(mine.id);
      expect(library.problem()).toBe('unavailable');
    });

    it('stores everything if the browser allows it after all', () => {
      vi.restoreAllMocks();
      add('three');
      expect(stored(mine.id)).toEqual(['one']);
      expect(stored(other.id)).toEqual(['two', 'three']);
      expect(readLibrary().ids).toEqual([mine.id, other.id]);
      expect(library.problem()).toBeNull();
    });
  });
});
