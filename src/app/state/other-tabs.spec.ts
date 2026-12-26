import { TestBed } from '@angular/core/testing';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { Player, SaveFile } from '../domain/models';
import { closePad, forgetRefused, openPad } from './browser-storage';
import { OtherTabs } from './other-tabs';
import { PlanStore, SAVE } from './plan-store';
import { SaveLibrary } from './save-library';
import { StoredPlans } from './save-storage';

const mine: SaveFile = { ...FICTIONAL_SAVE, sample: undefined, id: 'mine', name: 'Mine' };
const other: SaveFile = { ...mine, id: 'other', name: 'Other' };
const added: Player = { ...mine.players[0], id: 'new', name: 'Marek Sild', added: true };

describe('Another tab', () => {
  let store: PlanStore;
  let library: SaveLibrary;

  const read = <T>(key: string) => JSON.parse(localStorage.getItem(`groundsman.${key}`)!) as T;
  /** What another tab does: it stores something, and the browser tells this one. */
  const elsewhere = (key: string, value: unknown) => {
    if (value === null) localStorage.removeItem(`groundsman.${key}`);
    else localStorage.setItem(`groundsman.${key}`, JSON.stringify(value));
    window.dispatchEvent(new StorageEvent('storage', { key: `groundsman.${key}` }));
    TestBed.tick();
  };
  const setup = () => {
    TestBed.configureTestingModule({ providers: [{ provide: SAVE, useValue: null }] });
    library = TestBed.inject(SaveLibrary);
    store = TestBed.inject(PlanStore);
    TestBed.inject(OtherTabs);
  };

  beforeEach(() => {
    localStorage.clear();
    forgetRefused();
    setup();
    store.applyImport(mine, [], true);
    TestBed.tick();
  });
  afterEach(() => {
    closePad();
    vi.restoreAllMocks();
    forgetRefused();
  });

  it('is followed when it changes the open save, so both changes are kept', () => {
    elsewhere('save.mine', { ...mine, players: [...mine.players, added] });
    expect(store.byId().has('new')).toBe(true);
    expect(store.notice()).toBe('Up to date with your other tab');
    store.savePlayer({ ...added, id: 'here', name: 'Someone Here' });
    const ids = read<SaveFile>('save.mine').players.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining(['new', 'here']));
  });

  it('is followed when it moves players, without writing anything back', () => {
    store.move('p24', null, 'st', 0);
    TestBed.tick();
    const plans = read<StoredPlans>('plans.mine');
    plans.plans['4231w'].slots['st'] = ['p01'];
    const write = vi.spyOn(Storage.prototype, 'setItem');
    elsewhere('plans.mine', { ...plans, tiers: 4 });
    expect(store.plan().slots['st']).toEqual(['p01']);
    expect(store.tiers()).toBe(4);
    const written = write.mock.calls.map(([key]) => key).filter((k) => k !== 'groundsman.probe');
    expect(written).toEqual(['groundsman.plans.mine']);
  });

  it('drops an undo that would bring the old squad back', () => {
    store.removePlayer('p24');
    TestBed.tick();
    expect(store.undo()).not.toBeNull();
    elsewhere('save.mine', { ...store.save(), players: [...store.save().players, added] });
    expect(store.undo()).toBeNull();
  });

  it('does not change what is on screen here', () => {
    store.addLineup('Cup', 'copy');
    store.move('p24', null, 'st', 0);
    store.setSeason(store.baseSeason() + 1);
    TestBed.tick();
    const lineup = store.lineupId();
    const lineups = read<{ sets: Record<string, { open: string }> }>('lineups.mine');
    lineups.sets['4231w'].open = '4231w';
    elsewhere('lineups.mine', lineups);
    expect(store.lineupId()).toBe(lineup);
    expect(store.undo()).not.toBeNull();
    elsewhere('plans.mine', { ...read<StoredPlans>('plans.mine'), formationId: '442', tiers: 5 });
    expect(store.formationId()).toBe('4231w');
    expect(store.lineupId()).toBe(lineup);
    expect(store.season()).toBe(store.baseSeason() + 1);
  });

  it('can delete the formation shown here, and changes here are still kept', () => {
    const cells = ['st-2', 'am-0', 'am-2', 'am-4', 'dm-1', 'dm-3', 'd-0', 'd-1', 'd-3', 'd-4'];
    store.saveFormation({ id: 'own', name: 'Own', cells });
    store.setFormation('own');
    TestBed.tick();
    elsewhere('save.mine', { ...store.save(), formations: [] });
    const shown = store.formation().id;
    expect(store.formationId()).toBe(shown);
    store.move('p24', null, store.formation().slots[0].id, 0);
    TestBed.tick();
    const plans = read<StoredPlans>('plans.mine');
    expect(plans.formationId).toBe(shown);
    expect(Object.values(plans.plans[shown].slots).flat()).toContain('p24');
  });

  it('can add and delete lineups', () => {
    store.addLineup('Cup', 'copy');
    TestBed.tick();
    elsewhere('lineups.mine', null);
    expect(store.lineups()).toHaveLength(1);
    expect(store.lineupId()).toBe('4231w');
    store.move('p24', null, 'st', 0);
    TestBed.tick();
    expect(localStorage.getItem('groundsman.lineups.mine')).toBeNull();
  });

  it('closes what is open for a player it removed, and moves on with a new season', () => {
    store.edit('p24');
    store.selectedId.set('p24');
    const players = mine.players.filter((p) => p.id !== 'p24');
    elsewhere('save.mine', { ...mine, players, currentSeason: mine.currentSeason + 1 });
    expect(store.editing()).toBeNull();
    expect(store.selectedId()).toBeNull();
    expect(store.season()).toBe(mine.currentSeason + 1);
  });

  it('can start, rename and delete saves without this one losing track', () => {
    localStorage.setItem('groundsman.save.other', JSON.stringify(other));
    elsewhere('library', { activeId: 'other', ids: ['mine', 'other'], lastBackup: null });
    expect(library.saves().map((s) => s.name)).toEqual(['Mine', 'Other']);
    expect(store.save().id).toBe('mine');
    expect(library.activeId()).toBe('mine');
    elsewhere('save.other', { ...other, name: 'Renamed' });
    expect(library.saves()[1].name).toBe('Renamed');

    localStorage.removeItem('groundsman.save.mine');
    elsewhere('library', { activeId: 'other', ids: ['other'], lastBackup: null });
    expect(store.save().id).toBe('other');
    expect(store.notice()).toBe('Mine was deleted in another tab');
    expect(localStorage.getItem('groundsman.save.mine')).toBeNull();
  });

  it('never loses a save it just added when this one writes the list first', () => {
    localStorage.setItem('groundsman.save.other', JSON.stringify(other));
    localStorage.setItem(
      'groundsman.library',
      JSON.stringify({ activeId: 'other', ids: ['mine', 'other'], lastBackup: null }),
    );
    library.markBackedUp();
    expect(read<{ ids: string[] }>('library').ids).toEqual(['mine', 'other']);
  });

  it('is caught up with when this one is shown again', () => {
    const newer = { ...mine, players: [...mine.players, added] };
    localStorage.setItem('groundsman.save.mine', JSON.stringify(newer));
    window.dispatchEvent(new Event('pageshow'));
    expect(store.byId().has('new')).toBe(true);
  });

  it('is not mistaken for one when nothing changed, or a change here is still to be stored', () => {
    store.move('p24', null, 'st', 0);
    const said = store.notice();
    window.dispatchEvent(new Event('pageshow'));
    TestBed.tick();
    expect(store.plan().slots['st'][0]).toBe('p24');
    expect(store.notice()).toBe(said);
    expect(store.undo()).not.toBeNull();
  });

  it('is left alone while this one holds changes the browser would not store', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('no', 'QuotaExceededError');
    });
    store.savePlayer(added);
    vi.restoreAllMocks();
    elsewhere('save.mine', { ...mine, players: mine.players.slice(1) });
    expect(store.byId().has('new')).toBe(true);
  });

  it('is left alone during the tutorial and after the site data was cleared', () => {
    openPad({});
    elsewhere('save.mine', { ...mine, name: 'Changed' });
    expect(store.save().name).toBe('Mine');
    closePad();
    localStorage.clear();
    window.dispatchEvent(new Event('pageshow'));
    expect(store.save().name).toBe('Mine');
  });

  it('gives this one its save when there was none yet', () => {
    TestBed.resetTestingModule();
    localStorage.clear();
    setup();
    expect(store.hasSave()).toBe(false);
    localStorage.setItem('groundsman.save.mine', JSON.stringify(mine));
    elsewhere('library', { activeId: 'mine', ids: ['mine'], lastBackup: null });
    expect(store.save().name).toBe('Mine');
  });
});
