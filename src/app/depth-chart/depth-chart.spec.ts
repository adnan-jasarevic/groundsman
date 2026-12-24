import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { By } from '@angular/platform-browser';
import { App } from '../app';
import { DepthChart } from './depth-chart';
import { routes } from '../app.routes';
import { SaveFile } from '../domain/models';
import { PlanStore, SAVE } from '../state/plan-store';

const mine: SaveFile = { ...FICTIONAL_SAVE, sample: undefined };

describe('Depth chart position cards', () => {
  let store: PlanStore;

  async function open() {
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/depth-chart');
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  function card(el: HTMLElement, label: string): HTMLElement {
    return el.querySelector(`section.slot[aria-label="${label}"]`)!;
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), { provide: SAVE, useValue: null }],
    });
    store = TestBed.inject(PlanStore);
    store.applyImport(mine, [], true);
  });

  it('shows each tier as figures: tier, name, age, ability, potential and contract', async () => {
    const { el } = await open();
    const rows = [...card(el, 'D (C) right').querySelectorAll('.chip')].map((c) =>
      [...c.querySelectorAll('span:not(.icon, .century)')].map((s) => s.textContent!.trim()),
    );
    expect(rows[0]).toEqual(['1', 'Hallström', '33', '3.0', '3.0', '2027']);
    expect(card(el, 'D (C) right').querySelector('.chip .age.old')).not.toBeNull();
    expect(el.querySelector('app-stars')).toBeNull();
  });

  it('says how deep a position is now and two seasons on', async () => {
    const { el } = await open();
    expect(card(el, 'ST (C)').querySelector('.depth')!.textContent!.trim()).toBe(
      '3 deep · 2 in 28/29',
    );
    expect(card(el, 'AM (L)').querySelector('.depth.thin')!.textContent!.trim()).toBe(
      '2 deep · 1 in 28/29',
    );
  });

  it('counts players under contract per position and season', async () => {
    const { el } = await open();
    const row = [...el.querySelectorAll('.cover tbody tr')].find(
      (r) => r.querySelector('th')!.textContent!.replace(/\s+/g, ' ').trim() === 'D (C) right',
    )!;
    const cells = [...row.querySelectorAll('td')];
    expect(cells.map((c) => c.textContent!.trim())).toEqual(['3', '1', '1', '0']);
    expect(cells.map((c) => c.getAttribute('data-n'))).toEqual([null, '1', '1', '0']);
  });

  it('names the columns on every card', async () => {
    const { el } = await open();
    const heads = [...card(el, 'GK').querySelectorAll('.card-cols span')].map((s) => s.textContent);
    expect(heads.filter(Boolean)).toEqual(['Age', 'Abl', 'Pot', 'Ends']);
  });

  it('takes a player off a position from their row, with undo', async () => {
    const { el, fixture } = await open();
    const before = [...store.plan().slots['st']];
    card(el, 'ST (C)').querySelector<HTMLButtonElement>('.take-off')!.click();
    await fixture.whenStable();
    expect(store.plan().slots['st']).toEqual(before.slice(1));
    expect(store.notice()).toBe('R. Castellano moved to the bench');
    expect(el.querySelector('.notice')!.classList).toContain('fresh');
    el.querySelector<HTMLButtonElement>('.notice .text-btn')!.click();
    await fixture.whenStable();
    expect(store.plan().slots['st']).toEqual(before);
  });

  it('opens the add sheet from a position and from an open tier', async () => {
    const { el, fixture } = await open();
    card(el, 'AM (L)').querySelector<HTMLButtonElement>('.add-here')!.click();
    await fixture.whenStable();
    expect(store.addingTo()).toBe('aml');
    store.addingTo.set(null);
    card(el, 'AM (R)').querySelector<HTMLButtonElement>('.empty .open')!.click();
    expect(store.addingTo()).toBe('amr');
  });

  describe('list view', () => {
    async function openList() {
      const opened = await open();
      const list = opened.el.querySelector<HTMLInputElement>('.view-switch input[value="list"]')!;
      list.click();
      await opened.fixture.whenStable();
      return opened;
    }

    it('switches to a list grouped by position and remembers the choice', async () => {
      const { el } = await openList();
      expect(el.querySelector('.pitch')).toBeNull();
      const groups = [...el.querySelectorAll('section.dl-group')].map((g) =>
        g.getAttribute('aria-label'),
      );
      expect(groups[0]).toBe('ST (C)');
      expect(groups.length).toBe(store.formation().slots.length);
      expect(localStorage.getItem('groundsman.depthView')).toBe('list');
    });

    it('reorders with the up and down buttons and benches with the bench button', async () => {
      const { el, fixture } = await openList();
      const [first, second] = store.plan().slots['st'];
      const group = el.querySelector('section.dl-group[aria-label="ST (C)"]')!;
      group.querySelector<HTMLButtonElement>('.dl-row button[aria-label$=" down"]')!.click();
      await fixture.whenStable();
      expect(store.plan().slots['st'].slice(0, 2)).toEqual([second, first]);
      const up = group.querySelectorAll<HTMLButtonElement>('.dl-row .up')[1];
      up.click();
      await fixture.whenStable();
      expect(store.plan().slots['st'].slice(0, 2)).toEqual([first, second]);
      group.querySelector<HTMLButtonElement>('.dl-row button[aria-label^="Bench"]')!.click();
      await fixture.whenStable();
      expect(store.plan().slots['st']).not.toContain(first);
    });
  });

  describe('while dragging', () => {
    async function dragging(id: string, from: string | null, zone: string, index: number) {
      const { fixture, el } = await open();
      const chart = fixture.debugElement.query(By.directive(DepthChart))
        .componentInstance as unknown as { drag: { set(d: unknown): void } };
      chart.drag.set({ id, from, over: { zone, index } });
      await fixture.whenStable();
      const names = (label: string) =>
        [...card(el, label).querySelectorAll('.nm')].map((n) => n.textContent!.trim());
      return { el, names };
    }

    it('shows the card as it would look after the drop, without changing the plan or its size', async () => {
      store.setCoverMode(false);
      const [first] = store.plan().slots['st'];
      const before = { ...store.plan().slots };
      const { el, names } = await dragging(first, 'st', 'amc', 1);
      const target = card(el, 'AM (C)');
      expect(names('AM (C)')).toEqual(['Ferreira', 'Castellano', 'Novak']);
      expect(target.querySelector('.landing .nm')!.textContent).toBe('Castellano');
      expect(target.querySelector('.fate')!.textContent).toBe('Backup · T. Rahman to the bench');
      expect(target.querySelectorAll('[data-places] > *').length).toBe(store.tiers());
      expect(card(el, 'ST (C)').querySelector('.lifted .nm')!.textContent).toBe('Castellano');
      expect(store.plan().slots).toEqual(before);
    });

    it('says when a drop would change nothing', async () => {
      const { el } = await dragging(store.plan().slots['st'][1], 'st', 'st', 1);
      expect(card(el, 'ST (C)').querySelector('.fate')!.textContent).toBe('Stays as backup');
    });

    it('says so when the drop adds cover, and leaves the player where they were', async () => {
      const { el } = await dragging(store.plan().slots['st'][0], 'st', 'aml', 2);
      expect(card(el, 'AM (L)').querySelector('.fate')!.textContent).toBe(
        'Also covers as 3rd choice',
      );
      expect(el.querySelector('.lifted')).toBeNull();
    });

    it('marks the positions the player knows', async () => {
      const { el } = await dragging(store.plan().slots['st'][0], 'st', 'st', 0);
      expect(card(el, 'ST (C)').getAttribute('data-fit')).toBe('good');
      expect(card(el, 'ST (C)').querySelector('.fit')!.textContent).toBe('Natural');
      expect(card(el, 'GK').getAttribute('data-fit')).toBe('none');
    });
  });

  describe('dragging to add cover', () => {
    async function dropper() {
      const { fixture } = await open();
      const chart = fixture.debugElement.query(By.directive(DepthChart))
        .componentInstance as unknown as {
        drop(e: unknown): void;
      };
      return (id: string, from: string, to: string, altKey: boolean) =>
        chart.drop({ id, from, to, index: 1, altKey });
    }

    it('moves a player when the cover switch is off', async () => {
      store.setCoverMode(false);
      store.setTiers(4);
      const drop = await dropper();
      const id = store.plan().slots['st'][0];
      drop(id, 'st', 'amc', false);
      expect(store.plan().slots['st']).not.toContain(id);
      expect(store.plan().slots['amc'][1]).toBe(id);
    });

    it('adds cover unless switched off, and Alt does the opposite', async () => {
      store.setTiers(4);
      const drop = await dropper();
      const id = store.plan().slots['st'][0];
      drop(id, 'st', 'amc', false);
      expect(store.plan().slots['st'][0]).toBe(id);
      expect(store.plan().slots['amc'][1]).toBe(id);
      const other = store.plan().slots['gk'][0];
      drop(other, 'gk', 'dcl', true);
      expect(store.plan().slots['gk']).not.toContain(other);
      expect(store.plan().slots['dcl']).toContain(other);
      store.setCoverMode(false);
      const third = store.plan().slots['dr'][0];
      drop(third, 'dr', 'dl', true);
      expect(store.plan().slots['dr'][0]).toBe(third);
      expect(store.plan().slots['dl']).toContain(third);
    });

    it('remembers the cover switch', () => {
      store.setCoverMode(false);
      expect(localStorage.getItem('groundsman.dragAddsCover')).toBe('off');
    });
  });
});
