import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, withRouterConfig } from '@angular/router';
import { FakeAccount } from '../testing/fake-account';
import { FICTIONAL_SAVE } from '../testing/fictional-save';
import { App } from './app';
import { routes } from './app.routes';
import { Player, SaveFile } from './domain/models';
import { forgetRefused } from './state/browser-storage';
import { PlanStore, SAVE } from './state/plan-store';
import { SaveLibrary } from './state/save-library';
import { Sync } from './sync/sync';

const mine: SaveFile = { ...FICTIONAL_SAVE, sample: undefined, id: 'mine', name: 'Mine' };
const other: SaveFile = { ...mine, id: 'other', name: 'Other' };
const added: Player = { ...mine.players[0], id: 'new', name: 'Marek Sild' };

describe('When the open save is deleted elsewhere', () => {
  let store: PlanStore;
  let router: Router;
  let fixture: ComponentFixture<App>;
  let el: HTMLElement;

  async function open(url: string) {
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement as HTMLElement;
    await router.navigateByUrl(url);
    await fixture.whenStable();
  }
  /** Deletes it as another tab does, one key after the other, which leaves these in the list. */
  async function deleteInOtherTab(...left: SaveFile[]) {
    const ids = left.map((s) => s.id);
    TestBed.inject(SaveLibrary).add(left.map((save) => ({ save, plans: null })));
    localStorage.removeItem('groundsman.save.mine');
    window.dispatchEvent(new StorageEvent('storage', { key: 'groundsman.save.mine' }));
    TestBed.tick();
    const library = { activeId: ids[0] ?? null, ids, lastBackup: null };
    localStorage.setItem('groundsman.library', JSON.stringify(library));
    window.dispatchEvent(new StorageEvent('storage', { key: 'groundsman.library' }));
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    forgetRefused();
    // jsdom has no modal dialogs.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes, withRouterConfig({ resolveNavigationPromiseOnError: true })),
        { provide: SAVE, useValue: null },
      ],
    });
    router = TestBed.inject(Router);
    store = TestBed.inject(PlanStore);
    store.applyImport(mine, [], true);
    TestBed.tick();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    forgetRefused();
  });

  it.each(['/depth-chart', '/squad', '/season-timeline', '/shortlist'])(
    '%s makes way for the import screen, which says why',
    async (url) => {
      await open(url);
      await deleteInOtherTab();
      await vi.waitFor(() => expect(router.url).toBe('/import'));
      await fixture.whenStable();
      expect(el.querySelector('h1')?.textContent).toContain('Import from FM');
      expect(el.querySelector('.import-start [role=alert]')?.textContent).toBe(
        'Mine was deleted in another tab',
      );
    },
  );

  it('closes the edit sheet, and nothing typed goes anywhere', async () => {
    await open('/squad');
    store.edit('new');
    await fixture.whenStable();
    await deleteInOtherTab();
    expect(store.editing()).toBeNull();
    store.edit('new');
    expect(store.editing()).toBeNull();
    await vi.waitFor(() => expect(router.url).toBe('/import'));
  });

  it('stays where it is when another save takes over', async () => {
    await open('/squad');
    await deleteInOtherTab(other);
    expect(store.save().id).toBe('other');
    expect(router.url).toBe('/squad');
    expect(el.querySelector('.squad-notice')?.textContent).toContain('Mine was deleted');
  });

  it.each(['/saves', '/settings', '/guide'])('leaves %s open, which needs no save', async (url) => {
    await open(url);
    await deleteInOtherTab();
    expect(store.hasSave()).toBe(false);
    expect(router.url).toBe(url);
  });

  it('tries once when the import screen cannot be loaded', async () => {
    await open('/squad');
    const load = vi.fn(() => Promise.reject(new Error('gone')));
    router.resetConfig(
      routes.map((r) => (r.path === 'import' ? { ...r, loadComponent: load } : r)),
    );
    await deleteInOtherTab();
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    for (let i = 0; i < 5; i++) await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
    expect(load).toHaveBeenCalledTimes(1);
    expect(router.url).toBe('/squad');
  });

  it('goes to the import screen for one deleted on another device too', async () => {
    const account = new FakeAccount();
    vi.stubGlobal('fetch', account.fetch);
    await open('/squad');
    const sync = TestBed.inject(Sync);
    await sync.check();
    account.delete('mine');
    await sync.sync();
    await vi.waitFor(() => expect(router.url).toBe('/import'));
    await fixture.whenStable();
    expect(el.querySelector('.import-start [role=alert]')?.textContent).toBe(
      'Mine was deleted on another device',
    );
  });

  it('never claims to have kept a change with no save open', async () => {
    store.deleteSave('mine');
    const nothing = 'Nothing was saved, because no save is open';
    store.savePlayer(added);
    expect(store.notice()).toBe(nothing);
    expect(store.save().players).toEqual([]);
    store.savePlayer({ ...added, target: true });
    expect(store.notice()).toBe(nothing);
    expect(store.applyShortlist([{ ...added, target: true }])).toBe(false);
    expect(store.notice()).toBe(nothing);
    expect(store.undo()).toBeNull();
    store.setRules([]);
    expect(store.notice()).toBe(nothing);
    expect(store.applyImport(mine, [], false)).toBe(false);
    TestBed.tick();
    expect(Object.keys(localStorage).filter((key) => key.includes('mine'))).toEqual([]);
  });
});
