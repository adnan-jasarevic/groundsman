import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { Player, SaveFile } from '../domain/models';
import { PlanStore, SAVE } from '../state/plan-store';
import { ThemeStore } from '../state/theme';

const mine: SaveFile = { ...FICTIONAL_SAVE, sample: undefined };

describe('Season timeline', () => {
  let router: Router;

  async function open() {
    const fixture = TestBed.createComponent(App);
    await router.navigateByUrl('/season-timeline');
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  /** The desktop row for a position, found by its header text. */
  function row(el: HTMLElement, header: RegExp): HTMLTableRowElement {
    return [...el.querySelectorAll<HTMLTableRowElement>('.tl-grid tbody tr')].find((r) =>
      header.test(r.querySelector('th')!.textContent!.replace(/\s+/g, ' ').trim()),
    )!;
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), { provide: SAVE, useValue: null }],
    });
    router = TestBed.inject(Router);
    TestBed.inject(PlanStore).applyImport(mine, [], true);
  });

  it('is in the nav and shows the current season and the next three', async () => {
    const { el } = await open();
    expect(el.querySelector('.nav a[aria-current="page"]')!.textContent).toBe('Season timeline');
    const heads = [...el.querySelectorAll('.tl-grid thead .tl-sl')].map((h) =>
      h.textContent!.trim(),
    );
    expect(heads).toEqual(['2026/27 Now', '2027/28', '2028/29', '2029/30']);
  });

  it('ages players, colours contracts and drops leavers', async () => {
    const { el } = await open();
    const cells = row(el, /^D \(CR\)$/).querySelectorAll('td');

    const now = cells[0].querySelector('.tl-line.first')!;
    expect(now.querySelector('.tl-nm')!.textContent!.trim()).toBe('M. Hallström');
    expect(now.querySelector('.tl-abl')!.textContent).toContain('3.0');
    expect(now.querySelector('.tl-yr')!.getAttribute('data-state')).toBe('critical');
    expect(now.querySelector('.tl-yr')!.textContent).toContain('2027');
    expect(now.querySelector('.tl-age.old')!.textContent).toContain('33');

    const next = cells[1].querySelector('.tl-line.first')!;
    expect(next.querySelector('.tl-nm')!.textContent!.trim()).toBe('L. Brennan');
    expect(next.querySelector('.tl-age')!.textContent).toContain('28');
    expect(cells[1].querySelector('.tl-out')!.textContent).toBe('Out: M. Hallström, M. Rossi');
    expect(cells[2].textContent).not.toContain('Hallström');
  });

  it('shows a tier left open above others, and counts only the players', async () => {
    TestBed.inject(PlanStore).move('p19', 'aml', 'aml', 2);
    const { el } = await open();
    const cell = row(el, /^AM \(L\)$/).querySelector('td')!;
    const lines = [...cell.querySelectorAll('.tl-line')].map((l) => [
      l.querySelector('.tl-t')!.textContent!.trim(),
      l.querySelector('.tl-nm')!.textContent!.trim(),
    ]);
    expect(lines).toEqual([
      ['1', 'No starter'],
      ['2', 'P. Jansen'],
      ['3', 'K. Diallo'],
    ]);
    expect(cell.getAttribute('data-thin')).toBeNull();
    const phone = [...el.querySelectorAll('.tl-ph-row')].find((r) =>
      r.textContent!.includes('AM (L)'),
    )!;
    expect(phone.querySelector('small')!.textContent).toBe('No starter');
    expect(phone.querySelector('.tl-ph-n')!.textContent).toMatch(/2\s*$/);
  });

  it('marks positions that run out of cover', async () => {
    const { el } = await open();
    const cells = row(el, /^D \(CR\)$/).querySelectorAll('td');
    expect([...cells].map((c) => c.getAttribute('data-thin'))).toEqual([
      null,
      'no-cover',
      'no-cover',
      'empty',
    ]);
    expect(cells[1].textContent).toContain('Only one player, no cover');
    expect(cells[3].querySelector('.tl-none')!.textContent).toBe('No one under contract');
  });

  describe('with players who have left hidden', () => {
    beforeEach(() => {
      TestBed.inject(PlanStore).move('p08', 'dcr', 'dcr', 1);
      TestBed.inject(ThemeStore).setLeavers('hidden');
    });

    const lines = (cell: Element) =>
      [...cell.querySelectorAll('.tl-line')].map((l) => [
        l.querySelector('.tl-t')!.textContent!.trim(),
        l.querySelector('.tl-nm')!.textContent!.trim(),
      ]);

    it('still leaves out who is on loan this season', async () => {
      const store = TestBed.inject(PlanStore);
      const change: Record<string, Partial<Player>> = {
        p06: { transferStatus: 'loaned-out' },
        p25: { contractExpires: '2026-06-30' },
      };
      const players = store.save().players.map((p) => ({ ...p, ...change[p.id] }));
      store.save.set({ ...store.save(), players });
      const { el } = await open();
      const [now] = row(el, /^D \(CR\)$/).querySelectorAll('td');
      expect(now.textContent).not.toContain('Hallström');
      expect(now.getAttribute('data-thin')).toBe('no-cover');
    });

    it('leaves their tier open without a name, and nobody moves up', async () => {
      const { el } = await open();
      const cells = row(el, /^D \(CR\)$/).querySelectorAll('td');
      expect(lines(cells[0]).map(([, name]) => name)).toEqual([
        'M. Hallström',
        'L. Brennan',
        'M. Rossi',
      ]);
      for (const cell of [cells[1], cells[2]]) {
        expect(lines(cell)).toEqual([
          ['1', 'No starter'],
          ['2', 'L. Brennan'],
          ['3', 'Open'],
        ]);
        expect(cell.getAttribute('data-thin')).toBe('no-cover');
      }
      expect(cells[3].querySelector('.tl-none')!.textContent).toBe('No one under contract');
      expect(el.querySelector('.tl-out')).toBeNull();
    });

    it('drops them from Not in the plan without a gap', async () => {
      const store = TestBed.inject(PlanStore);
      store.move('p06', 'dcr', null, 0);
      const { el } = await open();
      const cells = el.querySelectorAll('.tl-unplaced td');
      expect(cells[0].textContent).toContain('M. Hallström');
      expect(cells[1].textContent).not.toContain('Hallström');
      expect(cells[1].querySelector('.tl-open')).toBeNull();
    });

    it('still shows a player who is out on loan this season as before', async () => {
      const store = TestBed.inject(PlanStore);
      store.savePlayer({ ...store.byId().get('p08')!, transferStatus: 'loaned-out' });
      const { el } = await open();
      const cells = row(el, /^D \(CR\)$/).querySelectorAll('td');
      expect(lines(cells[0]).map(([, name]) => name)).toEqual(['M. Hallström', 'M. Rossi']);
      expect(lines(cells[1])[1]).toEqual(['2', 'L. Brennan']);
    });
  });

  it('counts thin positions and final-year contracts per season', async () => {
    const { el } = await open();
    const counts = [...el.querySelectorAll('.tl-grid thead .tl-counts')].map((c) =>
      c.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(counts[0]).toBe('0 thin · 3 in final year');
    expect(counts[1]).toMatch(/^1 thin · \d+ in final year$/);
  });

  it('lists squad players outside the plan', async () => {
    const { el } = await open();
    const unplaced = el.querySelector('.tl-unplaced td')!;
    expect(unplaced.querySelectorAll('.tl-line').length).toBeGreaterThan(0);
    expect(unplaced.querySelector('.tl-line.first')).toBeNull();
  });

  it('counts contracts for the first team only, and lists the others by team', async () => {
    const store = TestBed.inject(PlanStore);
    const teams: Record<string, 'u21' | 'u18'> = { p24: 'u21', p27: 'u18' };
    store.save.set({
      ...store.save(),
      players: mine.players.map((p) => (teams[p.id] ? { ...p, team: teams[p.id] } : p)),
    });
    store.move('p27', null, 'dcr', 0);
    const { el } = await open();
    expect(el.querySelector('.tl-counts .final')!.textContent!.trim()).toBe(
      '2 in final year (first team)',
    );
    // Whoever is in the lineup shows, whichever team they are in.
    expect(
      row(el, /^D \(CR\)$/)
        .querySelector('.tl-nm')!
        .textContent!.trim(),
    ).toBe('C. Walsh');
    const heads = [...el.querySelectorAll('.tl-unplaced th')].map((th) =>
      th.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(heads).toEqual(['Not in the plan First team', 'Not in the plan U21']);
    expect(el.querySelector('.tl-ph-row[data-row="unplaced-u21"]')!.textContent).toContain('U21');
  });

  it('opens a position on a phone to show the names', async () => {
    const { fixture, el } = await open();
    const button = [...el.querySelectorAll<HTMLButtonElement>('.tl-ph-row')].find(
      (b) => b.textContent!.includes('D (CR)') && b.textContent!.includes('Hallström'),
    )!;
    expect(
      [...button.querySelectorAll('.tl-ph-n')].map((n) =>
        n.textContent!.replace(/.*: /, '').trim(),
      ),
    ).toEqual(['3', '1', '1', '0']);
    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const detail = el.querySelector(`#${button.getAttribute('aria-controls')}`)!;
    expect(detail.textContent).toContain('No one under contract');
  });

  describe('registration', () => {
    const hg: Record<string, 'club' | 'nation'> = {
      'Tom Ashworth': 'nation',
      'George Abbot': 'nation',
      'Adam Kowal': 'nation',
      'Tariq Rahman': 'club',
      'Ben Hughes': 'club',
    };

    beforeEach(() => {
      HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
        this.open = true;
      };
      HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event('close'));
      };
      Element.prototype.scrollIntoView ??= () => undefined;
      const store = TestBed.inject(PlanStore);
      const save = store.save();
      store.applyImport(
        {
          ...save,
          players: save.players.map((p) => (hg[p.name] ? { ...p, homegrown: hg[p.name] } : p)),
        },
        [],
        false,
      );
    });

    it('offers to set up rules until a rule set is on', async () => {
      const { fixture, el } = await open();
      expect(el.querySelector('.rg-none')!.textContent).toContain('Not checked');
      el.querySelector<HTMLButtonElement>('.rg-none .btn')!.click();
      await fixture.whenStable();
      expect(el.querySelector<HTMLDialogElement>('dialog.rg-sheet')!.open).toBe(true);
      expect(el.querySelectorAll('.rg-card').length).toBe(2);
    });

    it('asks for a whole number where one is missing or broken', async () => {
      const { fixture, el } = await open();
      el.querySelector<HTMLButtonElement>('.rg-none .btn')!.click();
      await fixture.whenStable();
      const box = el.querySelector<HTMLInputElement>('[id^="rg-homegrownPlaces"]')!;
      for (const [value, text] of [
        ['', 'Use whole numbers'],
        ['-1', 'Use whole numbers'],
        ['90', "can't be more than the squad size"],
      ]) {
        box.value = value;
        box.dispatchEvent(new Event('input'));
        el.querySelector('.rg-sheet form')!.dispatchEvent(new Event('submit'));
        await fixture.whenStable();
        expect(el.querySelector('.rg-sum.ef-error')!.textContent).toContain(text);
      }
    });

    it('checks each season, flags the ones that fail and opens the detail', async () => {
      const store = TestBed.inject(PlanStore);
      store.setRules(store.rules().map((r) => ({ ...r, on: r.id === 'premier-league' })));
      const { fixture, el } = await open();

      const cells = [...el.querySelectorAll<HTMLButtonElement>('.rg-rows .rg-cell')];
      expect(cells.length).toBe(4);
      // 22 players over 21, 3 of them homegrown: 19 for 17 open places.
      expect(cells[0].textContent).toContain('22 / 20');
      expect(cells[0].querySelector('.rg-gap')!.textContent).toBe('2 too many not homegrown');
      const flags = [...el.querySelectorAll('.tl-grid thead th')].map(
        (th) => !!th.querySelector('.rg-flag'),
      );
      expect(flags.slice(1)).toEqual(cells.map((c) => !!c.querySelector('.rg-gap')));

      cells[0].click();
      await fixture.whenStable();
      const panel = el.querySelector('.rg-panel')!;
      expect(cells[0].getAttribute('aria-expanded')).toBe('true');
      expect(panel.querySelector('.rg-seasons [aria-pressed="true"]')!.textContent).toContain(
        '2026/27',
      );
      expect(panel.textContent).toContain('T. Ashworth, A. Kowal, G. Abbot');
      expect(panel.textContent).toContain('5 places lost');

      cells[0].click();
      await fixture.whenStable();
      expect(el.querySelector('.rg-panel')).toBeNull();
    });

    it('says it is about the first team only once there are others', async () => {
      const store = TestBed.inject(PlanStore);
      store.setRules(store.rules().map((r) => ({ ...r, on: true })));
      const { fixture, el } = await open();
      const says = () => [...el.querySelectorAll('.rg-rows, .rg-ph')].map((e) => e.textContent);
      for (const text of says()) expect(text).not.toContain('First team only');
      store.savePlayer({ ...store.byId().get('p27')!, team: 'u18' });
      el.querySelector<HTMLButtonElement>('.rg-cell')!.click();
      await fixture.whenStable();
      for (const text of says()) expect(text).toContain('First team only');
      expect(el.querySelector('.rg-panel h2')!.textContent!.trim()).toBe('First-team registration');
    });

    it('closes the detail when no rule set is checked any more', async () => {
      const store = TestBed.inject(PlanStore);
      store.setRules(store.rules().map((r) => ({ ...r, on: true })));
      const { el, fixture } = await open();
      el.querySelector<HTMLButtonElement>('.rg-cell')!.click();
      await fixture.whenStable();
      expect(el.querySelector('.rg-panel')).not.toBeNull();
      store.setRules(store.rules().map((r) => ({ ...r, on: false })));
      await fixture.whenStable();
      expect(el.querySelector('.rg-panel')).toBeNull();
    });
  });
});
