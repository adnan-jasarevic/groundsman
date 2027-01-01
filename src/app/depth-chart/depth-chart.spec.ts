import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { By } from '@angular/platform-browser';
import { App } from '../app';
import { closestRows, DepthChart } from './depth-chart';
import { routes } from '../app.routes';
import { FORMATIONS } from '../domain/formations';
import { SaveFile } from '../domain/models';
import { nextSeason } from '../domain/new-season';
import { PlanStore, SAVE } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { ThemeStore } from '../state/theme';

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
    const rows = [...card(el, 'D (CR)').querySelectorAll('.chip')].map((c) =>
      [...c.querySelectorAll('span:not(.icon, .century)')].map((s) => s.textContent!.trim()),
    );
    expect(rows[0]).toEqual(['1', 'Hallström', '33', '3.0', '3.0', '2027']);
    expect(card(el, 'D (CR)').querySelector('.chip .age.old')).not.toBeNull();
    expect(el.querySelector('app-stars')).toBeNull();
  });

  it('sizes a long name by its longest part, and keeps the whole name for who needs it', async () => {
    const name = 'Ari Brannigan-Okonkwo';
    const players = mine.players.map((p) => (p.id === 'p06' ? { ...p, name } : p));
    store.save.set({ ...store.save(), players });
    const { el } = await open();
    const chip = card(el, 'D (CR)').querySelector('.chip.long')!;
    const shown = chip.querySelector<HTMLElement>('.nm')!;
    expect(shown.style.getPropertyValue('--len')).toBe('17');
    expect(shown.style.getPropertyValue('--part')).toBe('10');
    expect(chip.querySelector('.name')!.getAttribute('title')).toBe(name);
    expect(chip.getAttribute('aria-label')).toContain(name);
  });

  it('says how deep a position is now and two seasons on', async () => {
    const { el } = await open();
    expect(card(el, 'ST').querySelector('.depth')!.textContent!.trim()).toBe('3 deep · 2 in 28/29');
    expect(card(el, 'AM (L)').querySelector('.depth.thin')!.textContent!.trim()).toBe(
      '2 deep · 1 in 28/29',
    );
  });

  it('counts players under contract per position and season', async () => {
    const { el } = await open();
    const row = [...el.querySelectorAll('.cover tbody tr')].find(
      (r) => r.querySelector('th')!.textContent!.replace(/\s+/g, ' ').trim() === 'D (CR)',
    )!;
    const cells = [...row.querySelectorAll('td')];
    expect(cells.map((c) => c.textContent!.trim())).toEqual(['3', '1', '1', '0']);
    expect(cells.map((c) => c.getAttribute('data-n'))).toEqual([null, '1', '1', '0']);
  });

  it('lists the bench by team, the first on top, only when there are others', async () => {
    const { el, fixture } = await open();
    expect(el.querySelector('.bench h3')).toBeNull();
    const teams: Record<string, 'u21' | 'b'> = { p21: 'u21', p03: 'u21', p24: 'b' };
    store.save.set({
      ...store.save(),
      players: mine.players.map((p) => (teams[p.id] ? { ...p, team: teams[p.id] } : p)),
    });
    await fixture.whenStable();
    const list = [...el.querySelector('.bench')!.children].map((c) =>
      c.tagName === 'H3' ? c.textContent!.trim() : c.getAttribute('data-drag'),
    );
    const firsts = list.slice(1, list.indexOf('B team 1'));
    expect(list[0]).toBe(`First team ${firsts.length}`);
    expect(list.slice(1 + firsts.length)).toEqual(['B team 1', 'p24', 'U21 2', 'p21', 'p03']);

    el.querySelector<HTMLButtonElement>('.bench [data-drag="p21"] button')!.click();
    await fixture.whenStable();
    expect(el.querySelector('.detail-head p')!.textContent).toMatch(/ · U21$/);
  });

  it('takes a player off a position from their row, with undo', async () => {
    const { el, fixture } = await open();
    const before = [...store.plan().slots['st']];
    card(el, 'ST').querySelector<HTMLButtonElement>('.take-off')!.click();
    await fixture.whenStable();
    expect(store.plan().slots['st']).toEqual(before.slice(1));
    expect(store.notice()).toBe('R. Castellano moved to the bench');
    expect(el.querySelector('.notice')!.classList).toContain('fresh');
    el.querySelector<HTMLButtonElement>('.notice .text-btn')!.click();
    await fixture.whenStable();
    expect(store.plan().slots['st']).toEqual(before);
  });

  it('explains itself until the tips are read, and stays quiet after', async () => {
    const { el, fixture } = await open();
    expect(el.querySelector('.tips')!.textContent).toContain(
      'your lineup is saved as you change it',
    );
    el.querySelector<HTMLButtonElement>('.tips .btn')!.click();
    await fixture.whenStable();
    expect(el.querySelector('.tips')).toBeNull();
    fixture.destroy();
    expect((await open()).el.querySelector('.tips')).toBeNull();
  });

  it('says whether changes are being saved', async () => {
    const { el, fixture } = await open();
    expect(el.querySelector('.autosave')!.textContent).toContain('Autosaved');
    TestBed.inject(SaveLibrary).problem.set('unavailable');
    await fixture.whenStable();
    expect(el.querySelector('.autosave')!.textContent).toContain('Not being saved');
    expect(el.querySelector('.tips')!.textContent).not.toContain('is saved');
  });

  it('opens the add sheet from a position and from an open tier', async () => {
    const { el, fixture } = await open();
    card(el, 'AM (L)').querySelector<HTMLButtonElement>('.add-here')!.click();
    await fixture.whenStable();
    expect(store.addingTo()).toBe('aml');
    store.addingTo.set(null);
    card(el, 'AM (R)').querySelector<HTMLButtonElement>('.empty .open')!.click();
    expect(store.addingTo()).toBe('amr');
    expect(store.addingTier()).toBe(2);
  });

  it('shows a tier left open above others, and keeps their tier numbers', async () => {
    store.move('p19', 'aml', 'aml', 2);
    const { el } = await open();
    const rows = [...card(el, 'AM (L)').querySelectorAll('[data-places] > *')];
    expect(rows.map((r) => r.querySelector('.t')!.textContent!.trim())).toEqual(['1', '2', '3']);
    expect(rows[0].classList).toContain('gap');
    expect(rows[0].textContent).toContain('No starter');
    expect(rows[1].querySelector('.nm')!.textContent).toBe('Jansen');
    expect(rows[1].querySelector('.chip')!.getAttribute('data-tier')).toBe('backup');
    expect(card(el, 'AM (L)').querySelector('.depth')!.textContent).toContain('2 deep');
    const flags = [...el.querySelectorAll('.flags li')].map((f) => f.textContent!.trim());
    expect(flags).toContain('AM (L) has no starter');
  });

  it('closes its sheets when the page is left, so they are not open on the way back', async () => {
    const { fixture } = await open();
    store.openAdd('st', 1);
    store.editingFormation.set('new');
    await TestBed.inject(Router).navigateByUrl('/squad');
    await fixture.whenStable();
    expect(store.addingTo()).toBeNull();
    expect(store.addingTier()).toBeNull();
    expect(store.editingFormation()).toBeNull();
  });

  it('forgets Alt when the window loses focus, since its release is never seen', async () => {
    const { el, fixture } = await open();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true }));
    window.dispatchEvent(new Event('blur'));
    const chart = fixture.debugElement.query(By.directive(DepthChart)).componentInstance;
    chart.drag.set({ id: 'p21', from: 'st', over: null });
    await fixture.whenStable();
    expect(el.querySelector('.drag-hint')!.textContent).toContain('Adding as cover');
  });

  it('leaves the plan alone when dropped on a position the formation no longer has', async () => {
    await open();
    store.setFormation('433');
    const before = store.plan();
    store.move('p21', 'st', 'dml', 0);
    expect(store.plan()).toBe(before);
  });

  describe('player details', () => {
    async function select(id: string) {
      const opened = await open();
      document.body.append(opened.el);
      store.selectedId.set(id);
      await opened.fixture.whenStable();
      return opened;
    }

    it('moves to a position of the formation in use after switching to another', async () => {
      const { el, fixture } = await select('p11');
      store.setFormation('433');
      await fixture.whenStable();
      const [slot, tier] = el.querySelectorAll<HTMLSelectElement>('.move select');
      expect(slot.value).toBe('mc');
      expect(tier.value).toBe(String(store.slotsOf('p11')[0].tier));
      slot.value = 'mcl';
      slot.dispatchEvent(new Event('change'));
      el.querySelector<HTMLButtonElement>('.move .btn.primary')!.click();
      expect(store.plan().slots['mcl']).toContain('p11');
    });

    it('covers another position at the tier that is picked', async () => {
      const { el, fixture } = await select('p24');
      store.move('p19', 'aml', null, 0);
      await fixture.whenStable();
      const [slot, tier] = el.querySelectorAll<HTMLSelectElement>('.move select');
      slot.value = 'aml';
      slot.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      tier.value = '2';
      tier.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      el.querySelector<HTMLButtonElement>('.move .btn:not(.primary)')!.click();
      expect(store.plan().slots['aml']).toEqual(['p20', '', 'p24']);
    });

    it('moves to the open tier above when the one picked has no room, and shows it', async () => {
      store.move('p19', 'aml', 'aml', 2);
      const { el, fixture } = await select('p24');
      const [slot, tier] = el.querySelectorAll<HTMLSelectElement>('.move select');
      slot.value = 'aml';
      slot.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      tier.value = '1';
      tier.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      el.querySelector<HTMLButtonElement>('.move .btn.primary')!.click();
      await fixture.whenStable();
      expect(store.plan().slots['aml']).toEqual(['p24', 'p20', 'p19']);
      expect(el.querySelector('.places')!.textContent).toContain('AM (L), starter');
      expect(tier.value).toBe('0');
    });

    it('changes the tier in one position without touching the other', async () => {
      store.addTo('p21', 'aml');
      store.addTo('p21', 'amr');
      const { el, fixture } = await select('p21');
      const [slot, tier] = el.querySelectorAll<HTMLSelectElement>('.move select');
      slot.value = 'amr';
      slot.dispatchEvent(new Event('change'));
      tier.value = '0';
      tier.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      el.querySelector<HTMLButtonElement>('.move .btn.primary')!.click();
      expect(store.plan().slots['amr'][0]).toBe('p21');
      expect(store.plan().slots['aml']).toContain('p21');
      expect(store.plan().slots['st']).toContain('p21');
    });

    it('offers a tier there still is after the depth is lowered', async () => {
      const { el, fixture } = await select('p11');
      store.setTiers(5);
      await fixture.whenStable();
      const tier = () => el.querySelectorAll<HTMLSelectElement>('.move select')[1];
      tier().value = '4';
      tier().dispatchEvent(new Event('change'));
      store.setTiers(2);
      await fixture.whenStable();
      expect(tier().value).toBe('0');
      el.querySelector<HTMLButtonElement>('.move .btn.primary')!.click();
      expect(store.plan().slots['dml'][0]).toBe('p11');
    });

    it('keeps the focus when a button takes itself away', async () => {
      const { el, fixture } = await select('p21');
      el.querySelector<HTMLButtonElement>('.places .text-btn')!.click();
      await fixture.whenStable();
      expect(document.activeElement?.id).toBe('detail-name');
      el.querySelector<HTMLButtonElement>('.notice .text-btn')!.click();
      await fixture.whenStable();
      expect(document.activeElement?.classList).toContain('notice');
      el.querySelector<HTMLButtonElement>('.detail-actions .icon-btn')!.click();
      await fixture.whenStable();
      expect(document.activeElement?.closest('[data-drag]')?.getAttribute('data-drag')).toBe('p21');
    });
  });

  it('says a sold player is gone, not that their contract has ended', async () => {
    const players = mine.players.map((p) =>
      p.id === 'p21' ? { ...p, transferStatus: 'leaving' as const } : p,
    );
    store.applyImport({ ...mine, id: 'sold', players }, [], true);
    store.setSeason(2027);
    const { el, fixture } = await open();
    const said = card(el, 'ST').querySelector('.chip')!.getAttribute('aria-label')!;
    expect(said).toContain('no longer at the club');
    expect(said).not.toContain('contract ended');
    const list = el.querySelector<HTMLInputElement>('.view-switch input[value="list"]')!;
    list.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const row = el.querySelector('[data-row="st:p21"]')!;
    expect(row.querySelector('.contract')!.textContent).toBe('Left');
    expect(row.querySelector('.dl-state')!.textContent).toBe('Gone');
  });

  it('leaves players out on loan out of how deep a position is, until they are back', async () => {
    const id = store.plan().slots['st'][1];
    const players = store
      .save()
      .players.map((p) => (p.id === id ? { ...p, transferStatus: 'loaned-out' as const } : p));
    store.move('p21', 'st', 'st', 0);
    const depth = (el: HTMLElement) => card(el, 'ST').querySelector('.depth')!.textContent!.trim();
    const { el, fixture } = await open();
    expect(depth(el)).toBe('3 deep · 2 in 28/29');
    store.save.set({ ...store.save(), players });
    await fixture.whenStable();
    expect(depth(el)).toBe('2 deep · 2 in 28/29');
  });

  describe('with players who have left hidden', () => {
    // D (CR) is Hallström, Brennan, Rossi; only Brennan is still there in 2027/28.
    beforeEach(() => store.move('p08', 'dcr', 'dcr', 1));

    async function openLater(view: 'pitch' | 'list' = 'pitch') {
      TestBed.inject(ThemeStore).setLeavers('hidden');
      store.setSeason(2027);
      const opened = await open();
      if (view === 'list') {
        opened.el.querySelector<HTMLInputElement>('.view-switch input[value="list"]')!.click();
        await opened.fixture.whenStable();
      }
      return opened;
    }

    it.each(['pitch', 'list'] as const)('leaves their tiers open on the %s', async (view) => {
      const { el, fixture } = await openLater(view);
      const place = el.querySelector(`section[data-drop="dcr"]`)!;
      const rows = () =>
        [...place.querySelectorAll('[data-places] > *')].map(
          (r) => (r.querySelector('.nm') ?? r.querySelector('.open')!.firstChild!).textContent,
        );
      expect(rows()[0]).toBe('No starter');
      expect(rows()[1]).toContain('Brennan');
      expect(rows().length).toBe(3);
      expect(place.textContent).not.toMatch(/Hallström|Rossi/);
      // The flag still explains the empty place.
      const flags = el.querySelector('.flags')!.textContent;
      expect(flags).toContain('D (CR) has no starter after Hallström leaves');
      expect(flags).toContain('D (CR) has only one player');
      expect(el.querySelector('.chip.left, .dl-row.left, .row-btn.left')).toBeNull();
      store.setSeason(2026);
      await fixture.whenStable();
      expect(rows()[0]).toContain('Hallström');
    });

    it('changes nothing that is stored, and nothing without the setting', async () => {
      const plan = JSON.stringify(store.plan());
      const kept = () =>
        JSON.stringify(Object.entries(localStorage).filter(([k]) => k !== 'groundsman.leavers'));
      TestBed.tick();
      const before = kept();
      await openLater();
      expect(JSON.stringify(store.plan())).toBe(plan);
      expect(kept()).toBe(before);
      TestBed.inject(ThemeStore).setLeavers('grey');
      expect(store.hides(store.byId().get('p06')!)).toBe(false);
    });

    it('moves a hidden player down when their tier is filled, and says so', async () => {
      store.move('p25', 'dcr', null, 0);
      const { el, fixture } = await openLater();
      store.addTo('p13', 'dcr', 0);
      await fixture.whenStable();
      expect(store.plan().slots['dcr']).toEqual(['p13', 'p06', 'p08']);
      expect(el.querySelector('.notice')!.textContent).toContain(
        'F. Adeyemi also covers D (CR), starter. M. Hallström (hidden) moves to backup',
      );
      el.querySelector<HTMLButtonElement>('.notice .text-btn')!.click();
      expect(store.plan().slots['dcr']).toEqual(['p06', 'p08']);
    });

    it('names a hidden player who drops out of a full position', async () => {
      const { el, fixture } = await openLater();
      store.addTo('p13', 'dcr', 2);
      await fixture.whenStable();
      expect(store.plan().slots['dcr']).toEqual(['p06', 'p08', 'p13']);
      expect(el.querySelector('.notice')!.textContent).toContain(
        'M. Rossi (hidden) dropped out of that position',
      );
    });

    it('names a hidden player who moves up when someone is taken off', async () => {
      await openLater();
      store.move('p08', 'dcr', null, 0);
      expect(store.notice()).toBe(
        'L. Brennan no longer covers D (CR). M. Rossi (hidden) moves to backup at D (CR)',
      );
    });

    it('says who fills a position that looks open', async () => {
      await openLater();
      store.addCover('p13', 'dcr');
      expect(store.notice()).toContain(
        'D (CR) is full, counting M. Hallström (hidden), M. Rossi (hidden)',
      );
    });

    it('leaves them off the bench in later seasons only', async () => {
      store.move('p06', 'dcr', null, 0);
      const { el, fixture } = await openLater();
      const bench = () => el.querySelector('.bench')!.textContent;
      const count = () => Number(el.querySelector('.panel.grow .count')!.textContent);
      const later = count();
      expect(bench()).not.toContain('Hallström');
      expect(later).toBe(el.querySelectorAll('.bench-row').length);
      store.setSeason(2026);
      await fixture.whenStable();
      expect(bench()).toContain('Hallström');
      expect(count()).toBeGreaterThan(later);
    });

    it('hides them once that season has started too', async () => {
      const { save, turn } = nextSeason(store.save());
      store.startSeason(
        save,
        turn.gone.map((p) => p.id),
      );
      const { el } = await openLater();
      expect(store.season()).toBe(store.baseSeason());
      expect(store.plan().slots['dcr'][0]).toBe('p06');
      expect(card(el, 'D (CR)').textContent).toContain('No starter');
      expect(card(el, 'D (CR)').textContent).not.toContain('Hallström');
    });

    it('keeps showing a player who is out on loan', async () => {
      store.savePlayer({ ...store.byId().get('p08')!, transferStatus: 'loaned-out' });
      const { el, fixture } = await openLater();
      expect(card(el, 'D (CR)').textContent).toContain('Brennan');
      store.setSeason(2026);
      await fixture.whenStable();
      expect(card(el, 'D (CR)').querySelector('.chip.away')!.textContent).toContain('Brennan');
    });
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
      expect(groups[0]).toBe('ST');
      expect(groups.length).toBe(store.formation().slots.length);
      expect(localStorage.getItem('groundsman.depthView')).toBe('list');
    });

    it('says a transfer-listed player is gone next season, whatever the contract says', async () => {
      store.savePlayer({ ...store.byId().get('p21')!, transferStatus: 'transfer-listed' });
      store.setSeason(2027);
      const { el } = await openList();
      const row = el.querySelector('[data-row="st:p21"]')!;
      expect(row.querySelector('.contract')!.textContent).toBe('Left');
      expect(row.querySelector('.dl-state')!.textContent).toBe('Gone');
    });

    it('shows ability and potential as stars, with the figures', async () => {
      const ranged = store.save().players.find((p) => p.name === 'Ben Hughes')!;
      store.savePlayer({ ...ranged, potential: 3.5, potentialMax: 4 });
      const { el } = await openList();
      const row = el.querySelector('section.dl-group[aria-label="AM (R)"]')!;
      const hughes = [...row.querySelectorAll('.dl-row')][1];
      const text = (selector: string) =>
        [...hughes.querySelectorAll(`app-stars ${selector}`)].map((s) => s.textContent);
      expect(text('.fig')).toEqual(['2.5', '3.5–4.0']);
      expect(text('.sr-only')).toEqual(['Ability 2.5', 'Potential 3.5 to 4.0']);
      expect(hughes.querySelector('.abl')).toBeNull();
    });

    it('reorders with the up and down buttons and benches with the bench button', async () => {
      const { el, fixture } = await openList();
      const [first, second] = store.plan().slots['st'];
      const group = el.querySelector('section.dl-group[aria-label="ST"]')!;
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

  it('moves the last player down past an open tier in the list, and back', async () => {
    localStorage.setItem('groundsman.depthView', 'list');
    const { el, fixture } = await open();
    const button = (label: string) =>
      el
        .querySelector('section.dl-group[aria-label="AM (L)"]')!
        .querySelector<HTMLButtonElement>(`button[aria-label="Move Pim Jansen ${label}"]`)!;
    button('down').click();
    await fixture.whenStable();
    expect(store.plan().slots['aml']).toEqual(['p19', '', 'p20']);
    expect(button('down').disabled).toBe(true);
    button('up').click();
    await fixture.whenStable();
    expect(store.plan().slots['aml']).toEqual(['p19', 'p20']);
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
      expect(card(el, 'ST').querySelector('.lifted .nm')!.textContent).toBe('Castellano');
      expect(store.plan().slots).toEqual(before);
    });

    it('shows the tier a drop leaves open, and what that means', async () => {
      const { el } = await dragging('p19', 'aml', 'aml', 2);
      const rows = [...card(el, 'AM (L)').querySelectorAll('[data-places] > *')];
      expect(rows.length).toBe(store.tiers());
      expect(rows[0].querySelector('.open')!.textContent).toContain('No starter');
      expect(rows.slice(1).map((r) => r.querySelector('.nm')!.textContent)).toEqual([
        'Jansen',
        'Diallo',
      ]);
      expect(card(el, 'AM (L)').querySelector('.fate')!.textContent).toBe(
        '3rd choice · leaves no starter',
      );
    });

    it('says when a drop would change nothing', async () => {
      const { el } = await dragging(store.plan().slots['st'][1], 'st', 'st', 1);
      expect(card(el, 'ST').querySelector('.fate')!.textContent).toBe('Stays as backup');
    });

    it('says so when the drop adds cover, and leaves the player where they were', async () => {
      const { el } = await dragging(store.plan().slots['st'][0], 'st', 'aml', 2);
      expect(card(el, 'AM (L)').querySelector('.fate')!.textContent).toBe(
        'Also covers as 3rd choice',
      );
      expect(el.querySelector('.lifted')).toBeNull();
    });

    it('shows the open tier above when cover has no room where it is held', async () => {
      store.move('p19', 'aml', 'aml', 2);
      const { el } = await dragging(store.plan().slots['st'][0], 'st', 'aml', 1);
      const aml = card(el, 'AM (L)');
      expect(aml.querySelector('.fate')!.textContent).toBe('Also covers as starter');
      expect(aml.querySelector('[data-places] > *')!.classList).toContain('landing');
    });

    it('shows the open tier above for a move from the bench or another position too', async () => {
      store.setCoverMode(false);
      store.move('p19', 'aml', 'aml', 2);
      for (const [id, from] of [
        [store.bench()[0].id, null],
        [store.plan().slots['st'][0], 'st'],
      ] as const) {
        const { el } = await dragging(id, from, 'aml', 2);
        const aml = card(el, 'AM (L)');
        expect(aml.querySelector('.fate')!.textContent).toBe('Starter');
        expect(aml.querySelector('[data-places] > *')!.classList).toContain('landing');
      }
    });

    it('says who drops out when cover goes to a full position', async () => {
      const { el, names } = await dragging(store.plan().slots['st'][0], 'st', 'amc', 1);
      expect(card(el, 'AM (C)').querySelector('.fate')!.textContent).toBe(
        'Also covers as backup · T. Rahman to the bench',
      );
      expect(names('AM (C)')).toEqual(['Ferreira', 'Castellano', 'Novak']);
    });

    it('marks the positions the player knows', async () => {
      const { el } = await dragging(store.plan().slots['st'][0], 'st', 'st', 0);
      expect(card(el, 'ST').getAttribute('data-fit')).toBe('good');
      expect(card(el, 'ST').querySelector('.fit')!.textContent).toBe('Natural');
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

  describe('lineup menu', () => {
    async function openMenu() {
      const opened = await open();
      const { el, fixture } = opened;
      const button = el.querySelector<HTMLButtonElement>('.lu-open')!;
      const click = async (selector: string) => {
        el.querySelector<HTMLElement>(selector)!.click();
        await fixture.whenStable();
      };
      await click('.lu-open');
      return { ...opened, button, click };
    }

    it('adds a lineup, names it on the button, and switches back', async () => {
      const { el, fixture, button, click } = await openMenu();
      expect(button.textContent).toContain('Lineups');
      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(el.querySelector('.lu-panel')!.textContent).not.toContain('Delete');

      await click('.lu-new');
      const input = el.querySelector<HTMLInputElement>('#lu-name')!;
      expect(input.value).toBe('Lineup 2');
      input.value = '  Cup   team ';
      input.dispatchEvent(new Event('input'));
      el.querySelector('.lu-form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      expect(el.querySelector('.lu-panel')).toBeNull();
      expect(el.querySelector('.lu-open b')!.textContent).toBe('Cup team');

      await click('.lu-open');
      const rows = [...el.querySelectorAll<HTMLButtonElement>('.switch-save')].filter((b) =>
        b.closest('.lu-panel'),
      );
      expect(rows.map((b) => b.getAttribute('aria-current'))).toEqual([null, 'true']);
      rows[0].click();
      await fixture.whenStable();
      expect(store.lineup().name).toBe('First choice');
      expect(store.notice()).toBe('Switched to First choice');
    });

    it('refuses a name the formation already has, and an empty one', async () => {
      store.addLineup('Cup team', 'empty');
      const { el, fixture, click } = await openMenu();
      await click('.lu-rename');
      const input = el.querySelector<HTMLInputElement>('#lu-name')!;
      for (const [name, problem] of [
        ['first choice', 'already has a first choice'],
        [' ', 'Give the lineup a name'],
      ]) {
        input.value = name;
        input.dispatchEvent(new Event('input'));
        el.querySelector('.lu-form')!.dispatchEvent(new Event('submit'));
        await fixture.whenStable();
        expect(el.querySelector('#lu-problem')!.textContent).toContain(problem);
      }
      expect(store.lineup().name).toBe('Cup team');
    });

    it('closes on Escape', async () => {
      const { el, fixture } = await openMenu();
      el.querySelector('.lu-new')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      await fixture.whenStable();
      expect(el.querySelector('.lu-panel')).toBeNull();
    });
  });
});

describe('Pitch height', () => {
  it.each(FORMATIONS)('leaves $name on one screen', (formation) => {
    // The pitch is a card's height divided by this, so a small share makes it very tall.
    expect(closestRows(formation)).toBeGreaterThan(0.12);
  });
});
