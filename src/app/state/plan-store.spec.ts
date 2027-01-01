import { TestBed } from '@angular/core/testing';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { contractState } from '../domain/projection';
import { BY_HAND } from '../domain/manual-edits';
import { Player, PositionCode, SaveFile } from '../domain/models';
import { forgetRefused } from './browser-storage';
import { localDate, makeBackup, parseBackup } from './backup';
import { PlanStore, SAVE } from './plan-store';
import { SaveLibrary } from './save-library';
import { readPlans, readSave } from './save-storage';

describe('PlanStore', () => {
  let store: PlanStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [{ provide: SAVE, useValue: FICTIONAL_SAVE }] });
    store = TestBed.inject(PlanStore);
  });

  it('adds below the last tier of a position that is deeper than the depth', () => {
    store.setTiers(5);
    for (const id of ['p01', 'p24', 'p25', 'p08', 'p10']) store.addTo(id, 'st');
    const deep = store.plan().slots['st'].length;
    expect(deep).toBe(5);
    store.addLineup('Cup', 'copy');
    store.setTiers(3);
    store.openLineup(store.lineups()[0].id);
    expect(store.plan().slots['st'].length).toBe(5);
    expect(store.nextTier('st')).toBe(4);
  });

  it('says so when a player already plays where they are to cover', () => {
    const id = store.plan().slots['st'][0];
    store.addCover(id, 'st');
    expect(store.notice()).toContain('already plays ST');
  });

  it('covers at the tier asked for, and never pushes anyone out', () => {
    store.setTiers(3);
    store.move('p21', null, 'st', 0);
    while (store.plan().slots['st'].length > 2) {
      store.move(store.plan().slots['st'][2], 'st', null, 0);
    }
    const [first, second] = store.plan().slots['st'];
    store.addCover('p01', 'st', 0);
    expect(store.plan().slots['st']).toEqual(['p01', first, second]);
    store.addCover('p24', 'st', 0);
    expect(store.plan().slots['st']).toEqual(['p01', first, second]);
    expect(store.notice()).toContain('ST is full');
  });

  it('covers at the nearest open tier above when there is no room at the one asked for', () => {
    store.addLineup('Cup', 'empty');
    store.setTiers(4);
    store.move('p21', null, 'st', 2);
    store.move('p22', null, 'st', 3);
    store.addCover('p23', 'st', 2);
    expect(store.plan().slots['st']).toEqual(['', 'p23', 'p21', 'p22']);
    expect(store.notice()).toBe('H. Byrne also covers ST, backup');
    store.addCover('p24', 'st', 3);
    expect(store.plan().slots['st']).toEqual(['p24', 'p23', 'p21', 'p22']);
    expect(store.notice()).toMatch(/also covers ST, starter$/);
    store.undo()!();
    expect(store.plan().slots['st']).toEqual(['', 'p23', 'p21', 'p22']);
  });

  it('puts a player who is moved in at an open tier above, and undoes it', () => {
    const st = store.plan().slots['st'];
    const gk = store.plan().slots['gk'];
    const [bench] = store.bench();
    store.move(st[2], 'st', null, 0);
    store.move(st[0], 'st', 'st', 2);
    const before = store.plan().slots;
    expect(before['st']).toEqual(['', st[1], st[0]]);
    for (const [id, from] of [
      [bench.id, null],
      [gk[0], 'gk'],
      [store.shortlist()[0].id, null],
    ] as const) {
      store.move(id, from, 'st', 1);
      expect(store.plan().slots['st']).toEqual([id, st[1], st[0]]);
      expect(store.notice()).toMatch(/placed at ST, starter$/);
      if (from) expect(store.plan().slots[from]).not.toContain(id);
      store.undo()!();
      expect(store.plan().slots).toEqual(before);
    }
  });

  it('moves others down when a player who is moved in has room below', () => {
    const st = store.plan().slots['st'];
    const [bench] = store.bench();
    store.move(st[2], 'st', null, 0);
    store.move(bench.id, null, 'st', 0);
    expect(store.plan().slots['st']).toEqual([bench.id, st[0], st[1]]);
  });

  it('reorders within a position without filling the open tier above', () => {
    const st = store.plan().slots['st'];
    store.setTiers(4);
    store.move(st[0], 'st', 'st', 3);
    expect(store.plan().slots['st']).toEqual(['', st[1], st[2], st[0]]);
    store.move(st[0], 'st', 'st', 2);
    expect(store.plan().slots['st']).toEqual(['', st[1], st[0], st[2]]);
    store.move(st[1], 'st', 'st', 2);
    expect(store.plan().slots['st']).toEqual(['', st[0], st[1], st[2]]);
  });

  it('uses an open tier above for dragged cover, and pushes out the last one only when full', () => {
    const st = store.plan().slots['st'];
    const gk = store.plan().slots['gk'][0];
    expect(st.length).toBe(store.tiers());
    store.addCover(gk, 'st', 1);
    expect(store.plan().slots['st']).toEqual(st);
    store.move(gk, 'gk', 'st', 1, true);
    expect(store.plan().slots['st']).toEqual([st[0], gk, st[1]]);
    store.undo()!();
    expect(store.plan().slots['st']).toEqual(st);
    store.move(st[2], 'st', null, 0);
    store.move(st[0], 'st', 'st', 2);
    expect(store.plan().slots['st']).toEqual(['', st[1], st[0]]);
    store.move(gk, 'gk', 'st', 2, true);
    expect(store.plan().slots['st']).toEqual([gk, st[1], st[0]]);
  });

  it('rebuilds without anyone who has left or is out on loan', () => {
    const [away, gone] = store.plan().slots['st'];
    const change: Record<string, Partial<Player>> = {
      [away]: { transferStatus: 'loaned-out' },
      [gone]: { contractExpires: '2025-06-30' },
    };
    const players = store.save().players.map((p) => ({ ...p, ...change[p.id] }));
    store.move('p24', null, 'st', 0);
    store.save.set({ ...store.save(), players });
    store.resetPlan();
    const placed = store.placedIds();
    expect([placed.has(away), placed.has(gone)]).toEqual([false, false]);
    expect(store.plan().slots['st'].length).toBeGreaterThan(0);
  });

  it('rebuilds from the first team only, and leaves the others on the bench', () => {
    const [young, other] = store.plan().slots['st'];
    const players = store
      .save()
      .players.map((p) => (p.id === young ? { ...p, team: 'u21' as const } : p));
    store.save.set({ ...store.save(), players });
    store.resetPlan();
    expect(store.placedIds().has(young)).toBe(false);
    expect(store.placedIds().has(other)).toBe(true);
    expect(store.bench().map((p) => p.id)).toContain(young);
    store.move(young, null, 'st', 0);
    expect(store.plan().slots['st'][0]).toBe(young);
  });

  it('pushes out a player who has left before anyone still at the club', () => {
    store.setSeason(2027);
    const slot = 'dcr';
    const before = store.plan().slots[slot];
    expect(before.length).toBe(store.tiers());
    store.move('t01', null, slot, 0);
    const after = store.plan().slots[slot];
    expect(after[0]).toBe('t01');
    const stillHere = after.filter(
      (id) => contractState(store.byId().get(id)!, 2027, 'split', store.baseSeason()) !== 'left',
    );
    const activeBefore = before.filter(
      (id) => contractState(store.byId().get(id)!, 2027, 'split', store.baseSeason()) !== 'left',
    );
    for (const id of activeBefore) expect(stillHere).toContain(id);
  });

  it('keeps the sheet open for the next target when asked to', () => {
    const target = { ...store.shortlist()[0], id: 'new-1', name: 'Noel Ferris' };
    store.edit('new-target');
    store.savePlayer(target, true);
    expect(store.editing()).toBe('new-target');
    store.savePlayer({ ...target, id: 'new-2' });
    expect(store.editing()).toBeNull();
    expect(
      store
        .shortlist()
        .slice(-2)
        .map((t) => t.id),
    ).toEqual(['new-1', 'new-2']);
  });

  it('drops what only matters for a target once they sign, and undo brings it back', () => {
    const details = {
      priority: 'high',
      askingPrice: '€4.5M',
      wage: '€25K p/w',
      note: 'Quick',
    } as const;
    store.savePlayer({ ...store.shortlist()[0], ...details });
    const id = store.shortlist()[0].id;
    store.signTarget(id, '2030-06-30');
    const signed = store.byId().get(id)!;
    for (const key of Object.keys(details)) expect(signed).not.toHaveProperty(key);
    store.undo()!();
    expect(store.shortlist()[0]).toMatchObject(details);
  });

  it('stores an imported shortlist, takes removed targets off every lineup, and undoes it', () => {
    store.applyImport({ ...FICTIONAL_SAVE, sample: false }, [], true);
    const before = store.save();
    const [gone, stays, same] = before.shortlist;
    store.move(gone.id, null, 'st', 0);
    store.addLineup('Cup', 'copy');
    store.move(stays.id, null, 'st', 0);
    store.selectedId.set(gone.id);
    const arriving = { ...same, id: 'new', name: 'Noel Ferris', imported: true };
    const shortlist = [{ ...stays, age: 30 }, same, arriving];

    expect(store.applyShortlist(shortlist)).toBe(true);
    expect(store.save()).toEqual({ ...before, shortlist });
    expect(readSave(before.id)?.shortlist).toEqual(shortlist);
    expect(store.notice()).toBe('Shortlist imported from FM: 1 added, 1 updated, 1 taken off');
    expect(store.selectedId()).toBeNull();
    expect(store.plan().slots['st'][0]).toBe(stays.id);
    const placed = () => Object.values(store.entry().plans.plans).map((p) => p.slots['st']);
    expect(placed()).toHaveLength(2);
    expect(placed().flat()).not.toContain(gone.id);

    store.undo()!();
    expect(store.save()).toEqual(before);
    expect(readSave(before.id)?.shortlist).toEqual(before.shortlist);
    expect(placed().every((ids) => ids.includes(gone.id))).toBe(true);
    store.applyShortlist(before.shortlist);
    expect(store.notice()).toBe('Shortlist imported from FM: nothing changed');
  });

  it("remembers FM's name for an imported target who is renamed, and nothing else", () => {
    const [first, ...others] = store.save().shortlist;
    store.save.set({ ...store.save(), shortlist: [{ ...first, imported: true }, ...others] });
    const edit = (change: Partial<Player>) => {
      store.savePlayer({ ...store.byId().get(first.id)!, ...change });
      return store.byId().get(first.id)!;
    };
    expect(edit({ name: 'Nick Name', ability: 1 }).fm).toEqual({ name: first.name });
    expect(edit({ name: 'Other Name' }).fm).toEqual({ name: first.name });
    store.signTarget(first.id, null);
    expect(store.byId().get(first.id)!.fm).toEqual({ name: first.name });
    store.undo()!();
    expect(edit({ name: first.name }).fm).toBeUndefined();
  });

  it('keeps no FM name for a target added by hand', () => {
    const [target] = store.save().shortlist;
    store.savePlayer({ ...target, name: 'Nick Name' });
    expect(store.byId().get(target.id)).toEqual({ ...target, name: 'Nick Name' });
  });

  it("says when the browser wouldn't store an imported shortlist", () => {
    store.applyImport({ ...FICTIONAL_SAVE, sample: false }, [], true);
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      expect(store.applyShortlist([])).toBe(false);
      expect(store.notice()).toContain("This browser wouldn't store it");
      expect(store.shortlist()).toEqual([]);
    } finally {
      refuse.mockRestore();
      forgetRefused();
    }
  });

  it('adds a custom formation, switches to it and benches players in places it drops', () => {
    store.saveFormation({
      id: 'mine',
      name: 'Mine',
      cells: ['st-1', 'st-3', 'm-0', 'm-1', 'm-3', 'm-4', 'd-0', 'd-1', 'd-3', 'd-4'],
    });
    expect(store.formation().name).toBe('Mine');
    expect(store.save().formations?.length).toBe(1);
    store.move('p24', null, 'st-1', 0);
    store.saveFormation({
      id: 'mine',
      name: 'Mine',
      cells: ['st-2', 'st-3', 'm-0', 'm-1', 'm-3', 'm-4', 'd-0', 'd-1', 'd-3', 'd-4'],
    });
    expect(store.plan().slots['st-1']).toBeUndefined();
    expect(Object.keys(store.plan().slots)).not.toContain('st-1');
  });

  it('names twin custom slots by side and uses those names in flags', () => {
    store.saveFormation({
      id: 'mine',
      name: 'Mine',
      cells: ['st-0', 'st-1', 'st-2', 'am-0', 'am-4', 'dm-1', 'dm-3', 'd-0', 'd-1', 'd-3'],
    });
    expect(store.slotLabel('st-1')).toBe('ST (CL)');
    const texts = store.flags().map((f) => f.text);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('deletes a custom formation with an undo', () => {
    store.saveFormation({
      id: 'mine',
      name: 'Mine',
      cells: ['st-2', 'am-0', 'am-2', 'am-4', 'dm-1', 'dm-3', 'd-0', 'd-1', 'd-3', 'd-4'],
    });
    store.deleteFormation('mine');
    expect(store.formationId()).toBe('4231w');
    expect(store.save().formations).toEqual([]);
    store.undo()!();
    expect(store.formationId()).toBe('mine');
    expect(store.save().formations?.length).toBe(1);
  });

  it('adds a player as cover at the tier they were dropped on, keeping their place', () => {
    store.setTiers(4);
    const id = store.plan().slots['st'][0];
    const target = store.formation().slots.find((s) => !store.plan().slots[s.id].includes(id))!.id;
    store.move(id, 'st', target, 0, true);
    expect(store.plan().slots[target][0]).toBe(id);
    expect(store.plan().slots['st'][0]).toBe(id);
    expect(store.notice()).toMatch(/also covers .*, starter$/);
  });

  it('says a player still in the plan no longer covers the position they came off', () => {
    const store = TestBed.inject(PlanStore);
    const id = store.plan().slots['st'][0];
    store.setTiers(4);
    store.addTo(id, 'aml');
    expect(store.notice()).toMatch(/also covers AM \(L\)/);
    store.move(id, 'aml', null, 0);
    expect(store.notice()).toMatch(/no longer covers AM \(L\)$/);
    expect(store.plan().slots['st'][0]).toBe(id);
  });

  it('adds a player at the first open tier, or the last one of a full position', () => {
    const store = TestBed.inject(PlanStore);
    const [bench] = store.bench();
    const open = store
      .formation()
      .slots.find((s) => store.plan().slots[s.id].length < store.tiers())!;
    const at = store.plan().slots[open.id].length;
    store.addTo(bench.id, open.id);
    expect(store.plan().slots[open.id][at]).toBe(bench.id);
    const full = store.plan().slots['st'];
    expect(full.length).toBe(store.tiers());
    store.addTo(bench.id, 'st');
    expect(store.plan().slots['st']).toEqual([...full.slice(0, -1), bench.id]);
    store.undo()!();
    expect(store.plan().slots['st']).toEqual(full);
  });

  describe('with a tier left open', () => {
    const st = () => store.plan().slots['st'];

    it('leaves the tiers above open when a player goes to a lower one, with undo', () => {
      const before = store.plan().slots['aml'];
      expect(before).toEqual(['p19', 'p20']);
      store.move('p19', 'aml', 'aml', 2);
      expect(store.plan().slots['aml']).toEqual(['', 'p20', 'p19']);
      expect(store.notice()).toBe('K. Diallo placed at AM (L), 3rd choice');
      expect(store.flags().map((f) => f.text)).toContain('AM (L) has no starter');
      expect(store.wornSlots().has('aml')).toBe(false);
      store.undo()!();
      expect(store.plan().slots['aml']).toEqual(before);
    });

    it('never counts the open tier as a player', () => {
      store.move('p19', 'aml', 'aml', 2);
      expect(store.placedIds().has('')).toBe(false);
      expect(store.slotsOf('p20')).toContainEqual({ slotId: 'aml', tier: 1 });
      expect(store.wornSlots().get('aml')).toBeUndefined();
      store.move('p19', 'aml', null, 0);
      expect(store.plan().slots['aml']).toEqual(['', 'p20']);
      expect(store.wornSlots().get('aml')).toBe('no-cover');
    });

    it('fills the open tier first, or the one that was picked', () => {
      store.move('p19', 'aml', 'aml', 2);
      expect(store.nextTier('aml')).toBe(0);
      store.addTo('p24', 'aml');
      expect(store.plan().slots['aml']).toEqual(['p24', 'p20', 'p19']);
      store.move('p24', 'aml', null, 0);
      store.move('p19', 'aml', null, 0);
      store.addTo('p24', 'aml', 2);
      expect(store.plan().slots['aml']).toEqual(['p20', '', 'p24']);
      store.addCover('p25', 'aml');
      expect(store.plan().slots['aml']).toEqual(['p20', 'p25', 'p24']);
    });

    it('uses up the next open tier before anyone is pushed out', () => {
      store.move('p22', 'st', null, 0);
      store.move('p23', 'st', 'st', 2);
      expect(st()).toEqual(['p21', '', 'p23']);
      store.move('p24', null, 'st', 0);
      expect(st()).toEqual(['p24', 'p21', 'p23']);
      expect(store.notice()).not.toContain('bench');
    });

    it('closes open tiers before benching anyone when the depth goes down, with undo', () => {
      store.move('p21', 'st', null, 0);
      store.move('p22', 'st', 'st', 2);
      const before = store.plan().slots;
      expect(st()).toEqual(['', 'p23', 'p22']);
      store.setTiers(2);
      expect(st()).toEqual(['p23', 'p22']);
      expect(store.notice()).toContain('Players moved up into open tiers to fit');
      store.undo()!();
      expect(store.tiers()).toBe(3);
      expect(store.plan().slots).toEqual(before);
    });

    it('keeps the tier open when a leaver goes in a re-import or from the squad', () => {
      store.move('p21', 'st', null, 0);
      store.move('p22', 'st', 'st', 2);
      const players = FICTIONAL_SAVE.players.filter((p) => p.id !== 'p23');
      store.applyImport({ ...FICTIONAL_SAVE, players }, ['p23'], false);
      expect(st()).toEqual(['', 'p22']);
      store.removePlayer('p22');
      expect(st()).toEqual([]);
      store.undo()!();
      expect(st()).toEqual(['', 'p22']);
    });

    it('is stored with the plan, and comes back from a backup', () => {
      store.move('p19', 'aml', 'aml', 2);
      const { save, plans } = store.entry();
      const [entry] = parseBackup(JSON.stringify(makeBackup([{ save, plans }])));
      expect(entry.plans).toEqual(plans);
      expect(entry.plans!.plans['4231w'].slots['aml']).toEqual(['', 'p20', 'p19']);
    });
  });

  it('offers an undo after rebuilding a plan', () => {
    store.move('p24', null, 'st', 0);
    const edited = store.plan().slots['st'];
    store.resetPlan();
    expect(store.plan().slots['st']).not.toEqual(edited);
    store.undo()!();
    expect(store.plan().slots['st']).toEqual(edited);
  });

  it('keeps places for players who stay and drops leavers on a re-import', () => {
    store.move('p24', null, 'st', 0);
    const leaver = store.plan().slots['st'].find((id) => id !== 'p24')!;
    const save = { ...FICTIONAL_SAVE, id: FICTIONAL_SAVE.id, sample: false };
    save.players = save.players.filter((p) => p.id !== leaver);
    store.applyImport(save, [leaver], false);

    expect(store.plan().slots['st'][0]).toBe('p24');
    expect(Object.values(store.plan().slots).flat()).not.toContain(leaver);
    expect(store.notice()).toBe(`Imported ${save.players.length} players from FM`);
    expect(readSave(save.id)?.players.length).toBe(save.players.length);
  });

  it('saves a hand edit and remembers what FM said', () => {
    const before = store.byId().get('p06')!;
    store.edit('p06');
    store.savePlayer({ ...before, contractExpires: '2030-06-30' });
    const after = store.byId().get('p06')!;
    expect(after.contractExpires).toBe('2030-06-30');
    expect(after.fm).toEqual({ contractExpires: before.contractExpires });
    expect(store.editing()).toBeNull();
    expect(store.notice()).toBe('M. Hallström saved');
  });

  it('adds a player by hand to the bench', () => {
    const count = store.save().players.length;
    store.savePlayer({
      id: 'm-new',
      name: 'Jamie Hart',
      age: 19,
      nationality: 'ENG',
      positions: { ST: 3 },
      ability: 2,
      potential: 3,
    });
    expect(store.save().players.length).toBe(count + 1);
    expect(store.byId().get('m-new')).toMatchObject({ added: true });
    expect(store.bench().map((p) => p.id)).toContain('m-new');
  });

  it('removes a player from the squad and every plan, with undo', () => {
    const id = store.plan().slots['st'][0];
    const name = store.byId().get(id)!.name;
    store.removePlayer(id);
    expect(store.byId().has(id)).toBe(false);
    expect(Object.values(store.plan().slots).flat()).not.toContain(id);
    expect(store.save().removed).toEqual([name]);
    store.undo()!();
    expect(store.byId().has(id)).toBe(true);
    expect(store.plan().slots['st'][0]).toBe(id);
    expect(store.save().removed).toBeUndefined();
  });
});

describe('A save started by hand', () => {
  const empty: SaveFile = {
    ...FICTIONAL_SAVE,
    id: 'hand',
    name: 'Harju by hand',
    club: 'Harju Athletic',
    dataAsOf: '2026-01-05',
    dataNote: BY_HAND,
    players: [],
    shortlist: [],
    sample: undefined,
  };
  let store: PlanStore;

  const player = (id: string, name: string, position: PositionCode, ability = 3): Player => ({
    id,
    name,
    age: 24,
    nationality: 'EST',
    positions: { [position]: 3 },
    ability,
    potential: ability,
  });

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [{ provide: SAVE, useValue: null }] });
    store = TestBed.inject(PlanStore);
  });

  it('is stored and opened next to the saves already there', () => {
    const mine = { ...FICTIONAL_SAVE, sample: undefined };
    store.applyImport(mine, [], true);
    store.move('p24', null, 'st', 0);
    TestBed.tick();
    const saveBefore = JSON.stringify(readSave(mine.id));
    const plansBefore = JSON.stringify(readPlans(mine.id));

    expect(store.startByHand(empty)).toBe(true);
    TestBed.tick();
    expect(store.save().id).toBe('hand');
    expect(store.notice()).toBe('Harju by hand is ready. Add your first player');
    expect(TestBed.inject(SaveLibrary).activeId()).toBe('hand');
    expect(readSave('hand')?.players).toEqual([]);
    expect(JSON.stringify(readSave(mine.id))).toBe(saveBefore);
    expect(JSON.stringify(readPlans(mine.id))).toBe(plansBefore);
  });

  it('says so when the browser would not store it', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      expect(store.startByHand(empty)).toBe(false);
      expect(store.notice()).toContain("this browser wouldn't store it");
      expect(store.save().id).toBe('hand');
    } finally {
      setItem.mockRestore();
      forgetRefused();
    }
  });

  it('places players as they are added, without storing a plan first', () => {
    store.startByHand(empty);
    expect(Object.values(store.plan().slots).flat()).toEqual([]);
    store.setTiers(4);
    TestBed.tick();
    expect(readPlans('hand')?.plans).toEqual({});

    store.savePlayer(player('a', 'Juhan Tamm', 'GK'), true);
    expect(store.editing()).toBe('new');
    expect(store.notice()).toBe('J. Tamm added to the squad at GK, starter');
    store.savePlayer(player('b', 'Marek Sild', 'ST'));
    expect(store.editing()).toBeNull();
    store.savePlayer(player('c', 'Priit Kask', 'ST', 4));
    expect(store.plan().slots['gk']).toEqual(['a']);
    expect(store.plan().slots['st']).toEqual(['c', 'b']);
    expect(store.bench()).toEqual([]);
    expect(store.arranged()).toBe(false);
  });

  it('benches added players once the formation is arranged by hand', () => {
    store.startByHand(empty);
    store.savePlayer(player('a', 'Juhan Tamm', 'ST'));
    store.move('a', 'st', 'gk', 0);
    expect(store.arranged()).toBe(true);
    store.savePlayer(player('b', 'Marek Sild', 'ST'));
    expect(store.bench().map((p) => p.id)).toEqual(['b']);
    expect(store.notice()).toBe('M. Sild added to the squad, on the bench');

    // Another formation hasn't been touched, so it still follows the squad.
    store.setFormation(store.formations().find((f) => f.id !== store.formationId())!.id);
    expect(store.arranged()).toBe(false);
    expect(store.placedIds()).toContain('b');
  });

  it('keeps an arranged plan when the depth changes', () => {
    store.startByHand(empty);
    store.savePlayer(player('a', 'Juhan Tamm', 'ST'));
    store.move('a', 'st', 'gk', 0);
    store.setTiers(2);
    expect(store.plan().slots['gk']).toEqual(['a']);
    expect(store.plan().slots['st']).toEqual([]);
  });

  it('dates the data by the last entry until an import takes over', () => {
    store.startByHand(empty);
    store.savePlayer(player('a', 'Juhan Tamm', 'GK'));
    expect(store.save().dataAsOf).toBe(localDate());
    const imported = { ...store.save(), dataAsOf: '2026-02-01', dataNote: 'Imported from a.html' };
    store.applyImport(imported, [], false);
    store.savePlayer(player('b', 'Marek Sild', 'ST'));
    expect(store.save().dataAsOf).toBe('2026-02-01');
  });
});
