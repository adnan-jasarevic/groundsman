import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { BY_HAND } from '../domain/manual-edits';
import { Player, SaveFile } from '../domain/models';
import { planImport } from '../import/import-plan';
import { forgetRefused } from '../state/browser-storage';
import { localDate } from '../state/backup';
import { PlanStore, SAVE } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { readPlans, readSave } from '../state/save-storage';

const player = (id: string, over: Partial<Player> = {}): Player => ({
  id,
  name: `Player ${id}`,
  age: 20,
  nationality: 'EST',
  positions: { ST: 4 },
  ability: 3,
  potential: 4,
  added: true,
  ...over,
});
const hand: SaveFile = {
  ...FICTIONAL_SAVE,
  id: 'hand',
  name: 'By hand',
  sample: undefined,
  dataNote: BY_HAND,
  dataAsOf: '2026-01-05',
  seasonStyle: 'split',
  currentSeason: 2026,
  players: [
    player('stays'),
    player('away', { transferStatus: 'loaned-out' }),
    player('sold', { transferStatus: 'leaving' }),
    player('over', { contractExpires: '2027-06-30' }),
    player('listed', { transferStatus: 'transfer-listed' }),
  ],
  shortlist: [player('wanted', { target: true, added: undefined })],
};

describe('Start next season', () => {
  let router: Router;
  let store: PlanStore;

  async function open() {
    const fixture = TestBed.createComponent(App);
    await router.navigateByUrl('/squad');
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  type Page = Awaited<ReturnType<typeof open>>;
  const button = ({ el }: Page) => el.querySelector<HTMLButtonElement>('.next-season-btn');
  const dialog = ({ el }: Page) =>
    el.querySelector<HTMLDialogElement>('app-next-season dialog[open]');

  async function ask(page: Page) {
    button(page)!.click();
    await vi.waitFor(async () => {
      await page.fixture.whenStable();
      expect(dialog(page)).not.toBeNull();
    });
    return dialog(page)!;
  }
  async function press(page: Page, what: 'submit' | 'button') {
    dialog(page)!.querySelector<HTMLButtonElement>(`button[type=${what}]`)!.click();
    await new Promise((done) => setTimeout(done));
    await page.fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    forgetRefused();
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), { provide: SAVE, useValue: null }],
    });
    router = TestBed.inject(Router);
    store = TestBed.inject(PlanStore);
    store.startByHand(hand);
    TestBed.tick();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    forgetRefused();
  });

  it('is there for any save of your own with somebody in it', async () => {
    const page = await open();
    expect(button(page)!.textContent).toBe('Start next season');
    for (const over of [{ sample: true }, { players: [], shortlist: [] }]) {
      store.save.set({ ...hand, ...over });
      await page.fixture.whenStable();
      expect(button(page)).toBeNull();
    }
    store.save.set({ ...hand, dataNote: 'Imported from x.csv' });
    await page.fixture.whenStable();
    expect(button(page)).not.toBeNull();
  });

  it('works on an imported save, and an import into that season ages nobody again', async () => {
    const imported: SaveFile = {
      ...hand,
      dataNote: 'Imported from x.csv',
      players: [
        player('fm', { added: undefined, age: 25, fm: { age: 24 } }),
        player('typed'),
        player('sold', {
          added: undefined,
          transferStatus: 'leaving',
          fm: { transferStatus: null },
        }),
      ],
    };
    store.save.set(imported);
    const page = await open();
    await ask(page);
    await press(page, 'submit');
    const save = store.save();
    expect(save.dataAsOf).toBe(hand.dataAsOf);
    expect(save.players.map((p) => [p.id, p.age, p.fm])).toEqual([
      ['fm', 26, { age: 25 }],
      ['typed', 21, undefined],
    ]);

    const row = { name: 'Player fm', age: 26, positions: { ST: 4 as const } };
    const choices = { useFm: new Set<string>(), bringBack: new Set<string>(), season: 2027 };
    const next = planImport([row], save, [], choices);
    expect(next.turn).toBeNull();
    expect(next.edits).toEqual([]);
    expect(next.players.map((p) => [p.id, p.age])).toEqual([
      ['fm', 26],
      ['typed', 21],
    ]);
    expect(next.shortlist[0].age).toBe(21);
  });

  it('lists what will change first, and changes nothing on Cancel', async () => {
    const page = await open();
    const sheet = await ask(page);
    expect(sheet.querySelector('h2')!.textContent).toBe('Start 2027/28?');
    const lines = [...sheet.querySelectorAll('li')].map((li) =>
      li.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(lines).toEqual([
      'A year older: 4 players and 1 shortlist target.',
      'Back from last season’s loan: Player away',
      'Marked as leaving, so they go: Player sold',
      'Still transfer listed, so they stay: Player listed',
    ]);
    expect(sheet.textContent!.replace(/\s+/g, ' ')).toContain(
      'Contract over: Player over. They stay in your squad, shown as gone',
    );
    await press(page, 'button');
    expect(dialog(page)).toBeNull();
    expect(store.save()).toBe(hand);
  });

  it('starts the season with everyone in their places, and undoes it all at once', async () => {
    store.move('sold', null, 'st', 0);
    store.move('stays', null, 'st', 1);
    store.addLineup('Cup', 'copy');
    store.move('sold', 'st', 'st', 1);
    store.move('wanted', null, 'st', 2);
    TestBed.tick();
    const page = await open();
    store.setSeason(2028);
    const before = store.entry();
    const stored = localStorage.getItem('groundsman.save.hand');

    await ask(page);
    await press(page, 'submit');
    expect(store.season()).toBe(2027);
    expect(store.save()).toMatchObject({ currentSeason: 2027, dataAsOf: localDate() });
    expect(store.save().players.map((p) => p.age)).toEqual([21, 21, 21, 21]);
    expect(store.plan().slots['st']).toEqual(['stays', 'wanted']);
    expect(store.lineup().name).toBe('Cup');
    const plans = Object.values(readPlans('hand')!.plans);
    expect(plans).toHaveLength(2);
    for (const plan of plans) {
      expect(plan.slots['st']).toContain('stays');
      expect(plan.slots['st']).not.toContain('sold');
    }
    expect(store.notice()).toBe('2027/28 has started, and 1 player has left the squad');
    expect(store.isLeft(store.byId().get('over')!)).toBe(true);

    page.el.querySelector<HTMLButtonElement>('.squad-notice .text-btn')!.click();
    await page.fixture.whenStable();
    expect(store.entry()).toEqual(before);
    expect(store.season()).toBe(2028);
    expect(localStorage.getItem('groundsman.save.hand')).toBe(stored);
    expect(readPlans('hand')).toEqual(before.plans);
    expect(store.undo()).toBeNull();
  });

  it('can be started again and again, also in leagues that play in one year', async () => {
    store.save.set({ ...hand, seasonStyle: 'calendar', currentSeason: 2048 });
    const page = await open();
    for (const season of [2049, 2050, 2051]) {
      const sheet = await ask(page);
      expect(sheet.querySelector('h2')!.textContent).toBe(`Start ${season}?`);
      await press(page, 'submit');
      expect(store.season()).toBe(season);
    }
    expect(store.byId().get('stays')!.age).toBe(23);
    expect(store.byId().get('wanted')!.age).toBe(23);
  });

  it('works while the browser stores nothing', async () => {
    const page = await open();
    for (const error of ['QuotaExceededError', 'SecurityError']) {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('no', error);
      });
      const age = store.byId().get('stays')!.age;
      await ask(page);
      await press(page, 'submit');
      expect(store.byId().get('stays')!.age).toBe(age + 1);
      expect(TestBed.inject(SaveLibrary).problem()).not.toBeNull();
      expect(TestBed.inject(SaveLibrary).entry('hand')!.save).toEqual(store.save());
      vi.restoreAllMocks();
    }
  });

  it('is followed by another tab, and gives way when that one starts the season first', async () => {
    const page = await open();
    await ask(page);
    const elsewhere = { ...hand, currentSeason: 2027, players: [player('stays', { age: 21 })] };
    localStorage.setItem('groundsman.save.hand', JSON.stringify(elsewhere));
    window.dispatchEvent(new StorageEvent('storage', { key: 'groundsman.save.hand' }));
    await new Promise((done) => setTimeout(done));
    await page.fixture.whenStable();
    expect(dialog(page)).toBeNull();
    expect(store.season()).toBe(2027);
    expect(readSave('hand')).toEqual(elsewhere);
  });
});
