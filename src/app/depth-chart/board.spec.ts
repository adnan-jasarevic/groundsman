import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { SaveFile } from '../domain/models';
import { PlanStore, SAVE } from '../state/plan-store';
import { ThemeStore } from '../state/theme';

const mine: SaveFile = { ...FICTIONAL_SAVE, sample: undefined };
const PHONE = '(max-width: 760px)';

describe('Depth chart in each theme', () => {
  let store: PlanStore;
  let themes: ThemeStore;
  const matchMedia = window.matchMedia;

  async function open(phone = false) {
    window.matchMedia = ((query: string) => ({
      matches: phone && query === PHONE,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/depth-chart');
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const slot = (el: HTMLElement, label: string) =>
    el.querySelector<HTMLElement>(`section.slot[aria-label="${label}"]`)!;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), { provide: SAVE, useValue: null }],
    });
    store = TestBed.inject(PlanStore);
    store.applyImport(mine, [], true);
    themes = TestBed.inject(ThemeStore);
  });

  afterEach(() => {
    window.matchMedia = matchMedia;
    localStorage.clear();
    for (const name of ['data-theme', 'data-board', 'data-magnets', 'data-shirts', 'data-mow']) {
      document.documentElement.removeAttribute(name);
    }
  });

  it('leaves the grass, the seasons and Undo where they are on Groundsman', async () => {
    const { el } = await open();
    expect(el.querySelector('.turf')).not.toBeNull();
    expect(el.querySelector('.tray, .board-sheet')).toBeNull();
    expect(el.querySelector('.topbar .scrubber')).not.toBeNull();
    expect(el.querySelector('.pitch-wrap > .notice')).not.toBeNull();
  });

  it('writes the position on a magnet, with the side under it', async () => {
    themes.pick('whiteboard', { magnets: 'one' });
    const { el } = await open();
    expect(el.querySelector('.turf')).toBeNull();
    const text = (label: string) =>
      [...slot(el, label).querySelectorAll('.pos-mag > *')].map((e) => e.textContent);
    expect(text('ST (C)')).toEqual(['ST']);
    expect(text('GK')).toEqual(['GK']);
    expect(text('AM (L)')).toEqual(['AM', 'L']);
    expect(text('AM (C)')).toEqual(['AM', 'C']);
    expect(text('DM left')).toEqual(['DM', 'L']);
    expect(text('D (C) right')).toEqual(['D', 'CR']);
    expect(text('D (R)')).toEqual(['D', 'R']);
  });

  it('keeps the seasons and Undo in the tray', async () => {
    themes.pick('blackboard', { magnets: 'each' });
    const { fixture, el } = await open();
    const tray = el.querySelector('.tray')!;
    expect(el.querySelectorAll('.scrubber').length).toBe(1);
    expect(tray.querySelectorAll('.scrubber input').length).toBe(store.seasons().length);
    slot(el, 'ST (C)').querySelector<HTMLButtonElement>('.take-off')!.click();
    await fixture.whenStable();
    const undo = tray.querySelector<HTMLButtonElement>('.notice .text-btn')!;
    expect(undo.textContent).toBe('Undo');
    undo.click();
    await fixture.whenStable();
    expect(tray.querySelector('.notice span')!.textContent).toBe('Change undone');
  });

  it('marks a position whose starter place is open', async () => {
    themes.pick('markerboard', { magnets: 'one' });
    const { fixture, el } = await open();
    const starter = store.plan().slots['dl'][0];
    store.move(starter, 'dl', 'dl', 2);
    await fixture.whenStable();
    expect(slot(el, 'D (L)').classList).toContain('no-starter');
    expect(slot(el, 'D (L)').querySelector('.empty .open')!.textContent).toContain('No starter');
  });

  it('opens the tapped position in full under the pitch on a phone', async () => {
    themes.pick('whiteboard', { magnets: 'one' });
    const { fixture, el } = await open(true);
    const sheet = () => el.querySelector<HTMLElement>('.board-sheet .dl-group')!;
    expect(el.querySelector('.tray')).toBeNull();
    expect(sheet().getAttribute('aria-label')).toBe('ST (C)');

    slot(el, 'D (C) right').querySelector<HTMLButtonElement>('.pos-mag')!.click();
    await fixture.whenStable();
    expect(sheet().getAttribute('aria-label')).toBe('D (C) right');
    expect(slot(el, 'D (C) right').querySelector('.pos-mag')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(store.selectedId()).toBeNull();

    // Taking a player off leaves focus on the sheet's own add button.
    sheet().querySelector<HTMLButtonElement>('.dl-actions .icon-btn:last-child')!.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(sheet().querySelector('.add-here'));
    sheet().querySelector<HTMLButtonElement>('.dl-name')!.click();
    expect(store.selectedId()).toBe(store.plan().slots['dcr'][0]);
  });

  describe('with shirts', () => {
    const html = document.documentElement;

    it.each([
      ['one', 'one'],
      ['each', 'each'],
      ['text', 'one'],
    ] as const)('lays out %s like magnets for %s', async (shirts, magnets) => {
      themes.pick('groundsman', { shirts });
      const { el } = await open();
      expect(html.dataset).toMatchObject({ shirts, magnets });
      expect(slot(el, 'AM (L)').querySelector('.pos-mag')!.textContent!.trim()).toBe('AML');
      expect(slot(el, 'AM (L)').querySelector('.chip .abl')!.textContent).toBe('3.5');
    });

    it('gives only the goalkeeper gloves', async () => {
      const { el } = await open();
      const keepers = [...el.querySelectorAll('.slot.gk')].map((s) => s.getAttribute('aria-label'));
      expect(keepers).toEqual(['GK']);
    });

    it('says what the colours mean, on the pitch only', async () => {
      const { fixture, el } = await open();
      const pens = () =>
        [...el.querySelectorAll('.shirt-key [data-pen]')].map((s) => s.textContent!.trim());
      expect(pens()).toEqual(['Starter', 'Cover', 'Target']);
      el.querySelector<HTMLInputElement>('.view-switch input[value="list"]')!.click();
      await fixture.whenStable();
      expect(pens()).toEqual([]);
    });

    it('opens the tapped position in full on a phone', async () => {
      const { fixture, el } = await open(true);
      slot(el, 'GK').querySelector<HTMLButtonElement>('.pos-mag')!.click();
      await fixture.whenStable();
      expect(el.querySelector('.board-sheet .dl-group')!.getAttribute('aria-label')).toBe('GK');
    });
  });
});
