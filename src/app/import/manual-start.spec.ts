import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { SaveFile } from '../domain/models';
import { localDate } from '../state/backup';
import { PlanStore, SAVE } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { readSave } from '../state/save-storage';

const mine: SaveFile = { ...FICTIONAL_SAVE, sample: undefined };

describe('Start without an export', () => {
  let router: Router;
  let store: PlanStore;
  let fixture: ComponentFixture<App>;
  let el: HTMLElement;

  const field = (sel: string) => el.querySelector<HTMLInputElement>(sel)!;

  async function open(url: string) {
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement as HTMLElement;
    // Focus only lands on elements in the document.
    document.body.append(el);
    await router.navigateByUrl(url);
    await fixture.whenStable();
  }

  async function press(sel: string) {
    field(sel).click();
    await fixture.whenStable();
  }

  async function type(sel: string, value: string) {
    field(sel).value = value;
    field(sel).dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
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
  });

  it('makes an empty save and opens the sheet on the squad screen', async () => {
    await open('/import');
    await press('#start-by-hand');
    expect(document.activeElement?.id).toBe('ms-club');
    expect(el.querySelector('.drop')).toBeNull();
    expect(field('#ms-season').value).toBe('2026');

    await type('#ms-club', 'Harju Athletic');
    expect(field('#ms-name').value).toBe('Harju Athletic');
    await press('.manual button[type=submit]');

    expect(router.url).toBe('/squad');
    expect(store.save()).toMatchObject({
      name: 'Harju Athletic',
      club: 'Harju Athletic',
      shortCode: 'HA',
      game: 'FM27',
      seasonStyle: 'split',
      currentSeason: 2026,
      dataAsOf: localDate(),
      dataNote: 'Entered by hand',
      players: [],
      shortlist: [],
    });
    expect(readSave(store.save().id)).toEqual(store.save());
    expect(store.editing()).toBe('new');
    expect(el.querySelector('.save')?.textContent).toContain('FM27 · Entered by hand');
  });

  it('takes the game, how seasons run and the season', async () => {
    await open('/import');
    await press('#start-by-hand');
    await type('#ms-club', 'Harju Athletic');
    await press('.manual [name=ms-game]:not(:checked)');
    expect(field('#ms-season').value).toBe('2025');
    await press('.manual [name=ms-style]:not(:checked)');
    await type('#ms-season', '2048');
    expect([...el.querySelectorAll('.manual .on')].map((n) => n.textContent!.trim())).toEqual([
      'FM26',
      '2048 (season in one year)',
    ]);
    await press('.manual button[type=submit]');
    expect(store.save()).toMatchObject({
      game: 'FM26',
      seasonStyle: 'calendar',
      currentSeason: 2048,
    });
  });

  it('says what is missing and moves to the first problem', async () => {
    await open('/import');
    await press('#start-by-hand');
    expect(el.querySelector('.ef-error')).toBeNull();
    await type('#ms-season', '26');
    await press('.manual button[type=submit]');
    expect([...el.querySelectorAll('.ef-error')].map((n) => n.textContent)).toEqual([
      "Add your club's name.",
      'Enter a year from 1900 to 2300.',
    ]);
    expect(document.activeElement?.id).toBe('ms-club');
    expect(store.hasSave()).toBe(false);

    await type('#ms-club', 'Harju Athletic');
    await press('.manual button[type=submit]');
    expect(document.activeElement?.id).toBe('ms-season');
    expect(router.url).toBe('/import');
  });

  it('goes back to the file drop on Cancel', async () => {
    await open('/import');
    await press('#start-by-hand');
    await press('.manual-foot button[type=button]');
    expect(el.querySelector('.drop')).not.toBeNull();
    expect(document.activeElement?.id).toBe('start-by-hand');
    expect(store.hasSave()).toBe(false);
  });

  it.each(['/import', '/import?as=new'])('leaves the open save alone from %s', async (url) => {
    store.applyImport(mine, [], true);
    const before = JSON.stringify(readSave(mine.id));
    await open(url);
    await press('#start-by-hand');
    expect(el.querySelector('.import-target')).toBeNull();
    expect(el.querySelector('.manual-lead')?.textContent).toContain(`${mine.name} stays as it is.`);

    await type('#ms-club', mine.club);
    expect(field('#ms-name').value).toBe(`${mine.club} 2`);
    await type('#ms-name', mine.name.toUpperCase());
    await press('.manual button[type=submit]');
    expect(el.querySelector('.ef-error')?.textContent).toContain('You already have a save called');
    expect(store.save().id).toBe(mine.id);

    await type('#ms-name', 'By hand');
    await press('.manual button[type=submit]');
    expect(
      TestBed.inject(SaveLibrary)
        .saves()
        .map((s) => [s.name, s.players]),
    ).toEqual([
      [mine.name, mine.players.length],
      ['By hand', 0],
    ]);
    expect(JSON.stringify(readSave(mine.id))).toBe(before);
    expect(store.save().name).toBe('By hand');
  });

  it.each(['/depth-chart', '/squad', '/season-timeline', '/shortlist', '/saves', '/import'])(
    'shows %s without a player, with one and with a target',
    async (url) => {
      store.startByHand({ ...mine, id: 'hand', name: 'By hand', players: [], shortlist: [] });
      await open(url);
      const check = () => {
        expect(router.url).toBe(url);
        expect(el.querySelector('.page h1')).not.toBeNull();
        expect(el.textContent).not.toMatch(/NaN|undefined|Infinity/);
      };
      check();
      if (url === '/season-timeline')
        expect(el.querySelector('.tl-empty')?.textContent).toContain('No players in the squad yet');
      store.setRules(store.rules().map((r) => ({ ...r, on: true })));
      await fixture.whenStable();
      check();
      store.savePlayer({ ...mine.players[0], id: 'm-1' });
      store.savePlayer({ ...mine.shortlist[0], id: 'm-2' });
      await fixture.whenStable();
      check();
      expect(el.querySelector('.tl-empty, .squad-empty')).toBeNull();
    },
  );
});
