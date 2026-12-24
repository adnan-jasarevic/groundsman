import { TestBed } from '@angular/core/testing';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { contractState } from '../domain/projection';
import { BY_HAND } from '../domain/manual-edits';
import { Player, PositionCode, SaveFile } from '../domain/models';
import { localDate } from './backup';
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
    expect(store.slotLabel('st-1')).toBe('ST (C) centre-left');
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
