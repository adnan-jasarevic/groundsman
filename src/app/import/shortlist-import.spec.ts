import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import {
  FICTIONAL_HEADERS,
  FICTIONAL_ROWS,
  SHORTLIST_HEADERS,
  SHORTLIST_ROWS,
  toFmCsv,
} from '../../testing/fm-exports';
import { App } from '../app';
import { routes } from '../app.routes';
import { Player, SaveFile } from '../domain/models';
import { MOST_PLAYERS } from '../state/backup';
import { PlanStore, SAVE } from '../state/plan-store';

const LIST = toFmCsv(SHORTLIST_HEADERS, SHORTLIST_ROWS);
const [byHand] = FICTIONAL_SAVE.shortlist;
const earlier = (id: string, name: string): Player => ({ ...byHand, id, name, imported: true });

describe('Importing a shortlist', () => {
  let router: Router;
  let store: PlanStore;

  const mine = (over: Partial<SaveFile> = {}): SaveFile => ({
    ...FICTIONAL_SAVE,
    id: 's-a',
    sample: undefined,
    shortlist: [byHand, earlier('gone-1', 'Abel Roos'), earlier('gone-2', 'Bram Kuil')],
    ...over,
  });

  async function load(url: string, text: string) {
    const fixture = TestBed.createComponent(App);
    const el = fixture.nativeElement as HTMLElement;
    const press = async (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      await fixture.whenStable();
    };
    await router.navigateByUrl(url);
    await fixture.whenStable();
    await press('.paste .text-btn');
    const box = el.querySelector('textarea')!;
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await press('.paste .btn');
    return { fixture, el, press };
  }

  const words = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim();
  const kind = (el: HTMLElement) =>
    words(el.querySelector('.segmented:has([name=import-kind]) .on'));
  const button = (el: HTMLElement) =>
    el.querySelector<HTMLButtonElement>('.import-foot .btn.primary')!;
  const kindInput = (n: number) => `label:nth-child(${n}) > [name=import-kind]`;

  beforeEach(() => {
    localStorage.clear();
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), { provide: SAVE, useValue: null }],
    });
    router = TestBed.inject(Router);
    store = TestBed.inject(PlanStore);
  });

  it('previews it, imports it into the open save and can undo it', async () => {
    store.applyImport(mine(), [], true);
    const before = store.save();
    const { fixture, el, press } = await load('/import?as=shortlist', LIST);
    expect(kind(el)).toBe('Shortlist');
    expect(words(el.querySelector('.file-text small'))).toBe('CSV export · 4 players');
    expect([...el.querySelectorAll('.board-col h2')].map(words)).toEqual([
      '4New targets',
      '0Updated',
      '2Not in this file',
    ]);
    expect(words(el.querySelector('.board-also'))).toContain(`so they stay: ${byHand.name}`);
    // Nothing that belongs to a squad import.
    expect(el.querySelector('.import-target, [name=import-game], input[type=text]')).toBeNull();
    expect(words(button(el))).toBe('Update shortlist: 4 new');

    const ticks = () => [...el.querySelectorAll<HTMLInputElement>('.missing input')];
    expect(ticks().map((t) => t.checked)).toEqual([false, false]);
    await press('.missing input');
    expect(words(button(el))).toBe('Update shortlist: 4 new, 1 off');
    await press('.board-ask .text-btn');
    expect(ticks().map((t) => t.checked)).toEqual([true, true]);
    await press('.board-ask .text-btn');
    expect(ticks().map((t) => t.checked)).toEqual([false, false]);
    await press('.missing input');

    await press('.import-foot .btn.primary');
    expect(router.url).toBe('/shortlist');
    expect(store.shortlist().map((t) => t.name)).toEqual([
      byHand.name,
      'Bram Kuil',
      ...SHORTLIST_ROWS.map((r) => r[2]),
    ]);
    expect(words(el.querySelector('.sl-notice'))).toContain('4 added, 1 taken off');
    await press('.sl-notice .text-btn');
    expect(store.save()).toEqual(before);
    fixture.destroy();
  });

  it('shows what changed, and who is at the club already', async () => {
    const known = { ...earlier('noel', 'Noel Ferris'), age: 25, positions: { ST: 4 as const } };
    const [mate] = FICTIONAL_SAVE.players;
    store.applyImport(mine({ shortlist: [known] }), [], true);
    const row = [...SHORTLIST_ROWS[2]];
    row.splice(1, 2, '', mate.name);
    row[5] = String(mate.age);
    const { el } = await load(
      '/import',
      toFmCsv(SHORTLIST_HEADERS, [SHORTLIST_ROWS[0], row, ...SHORTLIST_ROWS.slice(1)]),
    );
    expect(kind(el)).toBe('Shortlist');
    expect(words(el.querySelector('.staying .changes'))).toContain('Age 25 → 26');
    expect(words(el.querySelector('.board-also'))).toBe(
      `Already at your club, not added: ${mate.name}`,
    );
  });

  it('can be switched to a squad and back, and suggests a squad for one', async () => {
    store.applyImport(mine(), [], true);
    const { fixture, el, press } = await load('/import', LIST);
    expect(kind(el)).toBe('Shortlist');
    await press(kindInput(1));
    expect(kind(el)).toBe('Squad');
    expect(el.querySelector('.import-target')).not.toBeNull();
    expect(words(button(el))).toBe('Import 4 players');
    await press(kindInput(2));
    expect(words(button(el))).toBe('Update shortlist: 4 new');
    await press('.file-chip .text-btn');
    expect(el.querySelector('.import-target')).not.toBeNull();
    fixture.destroy();

    const squad = toFmCsv(FICTIONAL_HEADERS, FICTIONAL_ROWS);
    const first = await load('/import', squad);
    expect(kind(first.el)).toBe('Squad');
    first.fixture.destroy();
    // Where the page was opened from decides before what the file looks like.
    const second = await load('/import?as=shortlist', squad);
    expect(kind(second.el)).toBe('Shortlist');
    second.fixture.destroy();
    const third = await load('/import?as=new', LIST);
    expect(kind(third.el)).toBe('Squad');
  });

  it('needs a save of your own', async () => {
    const { el } = await load('/import?as=shortlist', LIST);
    expect(words(el.querySelector('.board-none'))).toContain('start a save first');
    expect(button(el).disabled).toBe(true);
    expect(el.querySelector('.import-board')).toBeNull();
  });

  it("doesn't take the sample squad for a save of your own", async () => {
    store.applyImport(FICTIONAL_SAVE, [], true);
    const { el } = await load('/import?as=shortlist', LIST);
    expect(el.querySelector('.board-none')).not.toBeNull();
    expect(button(el).disabled).toBe(true);
  });

  it("won't make a shortlist too long to store", async () => {
    const shortlist = Array.from({ length: MOST_PLAYERS }, (_, i) =>
      earlier(`t${i}`, `Target ${i}`),
    );
    store.applyImport(mine({ shortlist: shortlist.slice(4) }), [], true);
    const fits = await load('/import?as=shortlist', LIST);
    expect(button(fits.el).disabled).toBe(false);
    fits.fixture.destroy();
    store.applyImport(mine({ shortlist: shortlist.slice(3) }), [], false);
    const { el, press } = await load('/import?as=shortlist', LIST);
    expect(button(el).disabled).toBe(true);
    expect(words(el.querySelector('.import-foot p'))).toContain('this would make 2,001');
    // Taking someone off makes room.
    await press('.missing input');
    expect(button(el).disabled).toBe(false);
  });

  it('says when the save it was for is deleted, and starts over with the ticks for another', async () => {
    store.applyImport(mine({ id: 's-b', name: 'Bravo' }), [], true);
    store.applyImport(mine({ name: 'Alpha' }), [], true);
    const { fixture, el, press } = await load('/import', LIST);
    await press('.missing input');
    expect(words(el.querySelector('.import-foot p'))).toContain('This updates Alpha.');
    store.deleteSave('s-a');
    await fixture.whenStable();
    expect(kind(el)).toBe('Shortlist');
    expect(words(el.querySelector('.import-problems'))).toContain(
      'Alpha was deleted in another tab, so this would update Bravo.',
    );
    expect(el.querySelectorAll('.missing input:checked').length).toBe(0);
  });

  it("sends FM's own shortlist files back for a web page", async () => {
    const fixture = TestBed.createComponent(App);
    const el = fixture.nativeElement as HTMLElement;
    await router.navigateByUrl('/import');
    await fixture.whenStable();
    const input = el.querySelector<HTMLInputElement>('.file-pick input')!;
    Object.defineProperty(input, 'files', { value: [{ name: 'Targets.SLF', size: 10 }] });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(words(el.querySelector('.import-error'))).toContain('as a web page instead');
  });
});
