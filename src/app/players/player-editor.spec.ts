import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { Player } from '../domain/models';
import { PlanStore, SAVE } from '../state/plan-store';

const DEAL_FIELDS = ['#ef-priority', '#ef-price', '#ef-wage', '#ef-note'];

describe('Player editor', () => {
  let store: PlanStore;
  let fixture: ComponentFixture<App>;

  const sheet = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLDialogElement>(
      'app-player-editor dialog.editor',
    )!;
  const field = (sel: string) => sheet().querySelector<HTMLInputElement>(sel)!;
  const button = (label: string) =>
    [...sheet().querySelectorAll<HTMLButtonElement>('.editor-foot button')].find(
      (b) => b.textContent!.trim() === label,
    );
  const status = () => sheet().querySelector('.editor-foot [aria-live="polite"]');

  function type(sel: string, value: string) {
    field(sel).value = value;
    field(sel).dispatchEvent(new Event(sel === '#ef-priority' ? 'change' : 'input'));
  }

  function pickStriker() {
    [...sheet().querySelectorAll<HTMLButtonElement>('.pos-spots button')]
      .find((b) => b.textContent!.includes('ST'))!
      .click();
  }

  async function edit(id: string) {
    store.edit(id);
    await fixture.whenStable();
  }

  async function press(label: string) {
    button(label)!.click();
    await fixture.whenStable();
  }

  async function save() {
    sheet().querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }

  beforeEach(async () => {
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
    store = TestBed.inject(PlanStore);
    store.applyImport({ ...FICTIONAL_SAVE, sample: undefined }, [], true);
    fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/shortlist');
    await fixture.whenStable();
  });

  it('changes a player whose age or stars an import or a new season left out of range', async () => {
    const [first, second] = store.save().players;
    store.save.set({
      ...store.save(),
      players: [
        { ...first, age: 61 },
        { ...second, age: 13, ability: 3.5, potential: 3, potentialMax: 4 },
        ...store.save().players.slice(2),
      ],
    });
    for (const { id } of [first, second]) {
      await edit(id);
      type('#ef-contract', '2055-06-30');
      await save();
      expect(store.editing()).toBeNull();
      expect(store.byId().get(id)!.contractExpires).toBe('2055-06-30');
    }
    await edit(first.id);
    type('#ef-age', '62');
    await save();
    expect(store.editing()).toBe(first.id);
  });

  it('closes when the browser goes back', async () => {
    await edit(store.save().players[0].id);
    expect(sheet().open).toBe(true);
    await TestBed.inject(Router).navigateByUrl('/squad');
    await fixture.whenStable();
    expect(store.editing()).toBeNull();
    expect(sheet().open).toBe(false);
  });

  it('keeps what another tab changed about the player while the sheet was open', async () => {
    const [player] = store.save().players;
    const change = async (changes: Partial<Player>) => {
      const players = store
        .save()
        .players.map((p) => (p.id === player.id ? { ...p, ...changes } : p));
      store.save.set({ ...store.save(), players });
      await fixture.whenStable();
    };
    await edit(player.id);
    type('#ef-age', '29');
    await change({ nationality: 'EST', age: 31 });
    expect(field('#ef-age').value).toBe('29');
    await save();
    expect(store.byId().get(player.id)).toMatchObject({ nationality: 'EST', age: 29 });
  });

  it('adds one target after another without closing the sheet', async () => {
    const before = store.shortlist().length;
    await edit('new-target');
    expect(status()!.textContent).toBe('');

    type('#ef-name', 'Noel Ferris');
    type('#ef-age', '26');
    type('#ef-club', 'Harbour City');
    type('#ef-priority', 'high');
    type('#ef-price', '€4.5M');
    type('#ef-wage', '€25K p/w');
    type('#ef-note', 'Watch again in the cup.');
    pickStriker();
    await fixture.whenStable();
    await press('Save and add another');

    expect(store.shortlist().length).toBe(before + 1);
    expect(sheet().open).toBe(true);
    expect(status()!.textContent).toBe('Noel Ferris added.');
    for (const sel of ['#ef-name', '#ef-age', '#ef-club', ...DEAL_FIELDS])
      expect(field(sel).value, sel).toBe('');
    expect(sheet().querySelector('.spot.on')).toBeNull();
    expect(sheet().querySelector('.ef-error')).toBeNull();
    expect(document.activeElement?.id).toBe('ef-name');

    type('#ef-name', 'Ivo Brandt');
    type('#ef-age', '19');
    pickStriker();
    await fixture.whenStable();
    await press('Save and add another');

    const [first, second] = store.shortlist().slice(before);
    expect(store.shortlist().length).toBe(before + 2);
    expect(first.name).toBe('Noel Ferris');
    expect(second.name).toBe('Ivo Brandt');
    expect(second.id).not.toBe(first.id);
    for (const key of ['club', 'priority', 'askingPrice', 'wage', 'note'])
      expect(second).not.toHaveProperty(key);
    expect(status()!.textContent).toBe('Ivo Brandt added.');

    await press('Cancel');
    expect(sheet().open).toBe(false);
    await edit('new-target');
    expect(status()!.textContent).toBe('');
  });

  it('shows what is missing instead of saving an incomplete target', async () => {
    const before = store.shortlist().length;
    await edit('new-target');
    type('#ef-name', 'Noel Ferris');
    await fixture.whenStable();
    await press('Save and add another');

    expect(store.shortlist().length).toBe(before);
    expect(sheet().open).toBe(true);
    expect(field('#ef-name').value).toBe('Noel Ferris');
    expect(field('#ef-age').getAttribute('aria-invalid')).toBe('true');
    expect(sheet().querySelectorAll('.ef-error').length).toBe(2);
    expect(status()!.textContent).toBe('');
  });

  it('saves the scouting fields, loads them again and drops the ones cleared', async () => {
    const id = store.shortlist()[0].id;
    const stored = () => store.shortlist().find((t) => t.id === id)!;
    await edit(id);
    expect(button('Save and add another')).toBeUndefined();
    type('#ef-priority', 'medium');
    type('#ef-price', '  €3M - €4.2M ');
    type('#ef-wage', '£18K p/w');
    type('#ef-note', ' Left-footed.\nAgent is keen. ');
    await save();
    expect(stored()).toMatchObject({
      priority: 'medium',
      askingPrice: '€3M - €4.2M',
      wage: '£18K p/w',
      note: 'Left-footed.\nAgent is keen.',
    });

    await edit(id);
    expect(DEAL_FIELDS.map((sel) => field(sel).value)).toEqual([
      'medium',
      '€3M - €4.2M',
      '£18K p/w',
      'Left-footed.\nAgent is keen.',
    ]);
    for (const sel of DEAL_FIELDS) type(sel, '');
    await save();
    for (const key of ['priority', 'askingPrice', 'wage', 'note'])
      expect(stored()).not.toHaveProperty(key);
  });

  it('keeps the scouting fields off the squad sheet, and the extra button off an edit', async () => {
    for (const id of [store.save().players[0].id, 'new']) {
      await edit(id);
      expect(field('#ef-name')).not.toBeNull();
      for (const sel of DEAL_FIELDS) expect(field(sel), sel).toBeNull();
      expect(!!button('Save and add another')).toBe(id === 'new');
      expect(!!status()).toBe(id === 'new');
      await press('Cancel');
    }
  });

  it('adds one squad player after another without closing the sheet', async () => {
    const before = store.save().players.length;
    await edit('new');
    expect(document.activeElement?.id).toBe('ef-name');
    await press('Save and add another');
    expect(store.save().players.length).toBe(before);
    expect(field('#ef-name').getAttribute('aria-invalid')).toBe('true');

    for (const [name, age] of [
      ['Noel Ferris', '26'],
      ['Ivo Brandt', '19'],
    ]) {
      type('#ef-name', name);
      type('#ef-age', age);
      type('#ef-status', 'Squad Player');
      type('#ef-contract', '2029-06-30');
      pickStriker();
      await fixture.whenStable();
      await press('Save and add another');
      expect(sheet().open).toBe(true);
      expect(status()!.textContent).toBe(`${name} added.`);
      for (const sel of ['#ef-name', '#ef-age', '#ef-status', '#ef-contract'])
        expect(field(sel).value, sel).toBe('');
      expect(sheet().querySelector('.spot.on')).toBeNull();
      expect(sheet().querySelector('.ef-error')).toBeNull();
      expect(document.activeElement?.id).toBe('ef-name');
    }

    const added = store.save().players.slice(before);
    expect(added.map((p) => p.name)).toEqual(['Noel Ferris', 'Ivo Brandt']);
    expect(new Set(added.map((p) => p.id)).size).toBe(2);
    expect(added.every((p) => p.added && !p.target)).toBe(true);
    expect(store.shortlist().length).toBe(3);
  });

  it('says where a new player goes before and after the formation is arranged', async () => {
    const intro = () => sheet().querySelector('.editor-head p')!.textContent;
    await edit('new');
    expect(intro()).toContain('go where they fit');
    await press('Cancel');
    store.move('p24', null, 'st', 0);
    await edit('new');
    expect(intro()).toContain('They join the bench.');
  });

  it('says what an import does to a player added by hand, and to edits', async () => {
    const intro = () => sheet().querySelector('.editor-head p')!.textContent;
    const player = store.byId().get('p07')!;
    await edit('p07');
    expect(intro()).toContain('Your changes stay when you import again.');
    store.savePlayer({ ...player, id: 'by-hand', name: 'Noel Ferris' });
    await edit('by-hand');
    expect(intro()).toContain('take the values the export has');
    expect(intro()).not.toContain('Your changes stay');
  });

  /** The box as the browser reports it while someone is halfway through typing a date. */
  function halfTyped(input: HTMLInputElement, bad: boolean) {
    Object.defineProperty(input, 'validity', { configurable: true, value: { badInput: bad } });
  }

  describe('team', () => {
    const pickTeam = (team: string) => {
      field('#ef-team').value = team;
      field('#ef-team').dispatchEvent(new Event('change'));
    };

    it('changes the team without marking an edit, and keeps places in an arranged lineup', async () => {
      store.move('p07', 'dcl', 'dcl', 1);
      const places = store.slotsOf('p07');
      await edit('p07');
      expect(field('#ef-team').value).toBe('first');
      pickTeam('u21');
      await fixture.whenStable();
      expect(sheet().querySelector('.fm-was')).toBeNull();
      await save();
      expect(store.byId().get('p07')).toMatchObject({ team: 'u21' });
      expect(store.byId().get('p07')!.fm).toBeUndefined();
      expect(store.slotsOf('p07')).toEqual(places);

      await edit('p07');
      expect(field('#ef-team').value).toBe('u21');
      pickTeam('first');
      await save();
      expect(store.byId().get('p07')).not.toHaveProperty('team');
    });

    it('says when a lineup that follows the squad lets the player go', async () => {
      await edit('p07');
      pickTeam('b');
      await save();
      expect(store.slotsOf('p07')).toEqual([]);
      expect(store.notice()).toBe('D. Varga saved, now on the bench');
    });

    it('adds a player to another team, on the bench, and starts the next one in the first', async () => {
      await edit('new');
      pickTeam('u18');
      await fixture.whenStable();
      expect(sheet().querySelector('.editor-head p')!.textContent).toContain('join the bench');
      type('#ef-name', 'Marek Sild');
      type('#ef-age', '16');
      pickStriker();
      await press('Save and add another');
      const added = store.save().players.at(-1)!;
      expect([added.name, added.team]).toEqual(['Marek Sild', 'u18']);
      expect(store.slotsOf(added.id)).toEqual([]);
      expect(field('#ef-team').value).toBe('first');
    });

    it('is not asked for a shortlist target, who signs for the first team', async () => {
      const { id } = store.shortlist()[0];
      await edit(id);
      expect(field('#ef-team')).toBeNull();
      store.closeEditor();
      store.signTarget(id, null);
      expect(store.byId().get(id)).not.toHaveProperty('team');
    });
  });

  it('leaves a half-typed contract date alone and asks for the rest before saving', async () => {
    const { id, contractExpires } = store.save().players[0];
    await edit(id);
    const box = field('#ef-contract');
    let written = 0;
    const own = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
    halfTyped(box, true);
    Object.defineProperty(box, 'value', {
      configurable: true,
      get: () => '',
      set: () => written++,
    });
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(written).toBe(0);

    await save();
    expect(sheet().open).toBe(true);
    expect(store.save().players[0].contractExpires).toBe(contractExpires);
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(sheet().querySelector('#ef-contract-note')!.textContent).toContain('whole date');

    halfTyped(box, false);
    Object.defineProperty(box, 'value', own);
    type('#ef-contract', '2031-06-30');
    await save();
    expect(sheet().open).toBe(false);
    expect(store.save().players[0].contractExpires).toBe('2031-06-30');
  });

  it("refuses a contract year that can't be right", async () => {
    await edit('p01');
    type('#ef-contract', '0028-06-30');
    await save();
    expect(sheet().open).toBe(true);
    expect(store.byId().get('p01')!.contractExpires).toBe('2028-06-30');
  });

  it('shows a missing rating as not set, not as half a star', async () => {
    store.savePlayer({ ...store.byId().get('p01')!, ability: 0, potential: 0 });
    await edit('p01');
    const shown = (sel: string) =>
      sheet().querySelector<HTMLSelectElement>(sel)!.selectedOptions[0].textContent;
    expect([shown('#ef-ability'), shown('#ef-potential')]).toEqual(['Not set', 'Not set']);
    await edit('p02');
    expect(sheet().querySelector('#ef-ability')!.textContent).not.toContain('Not set');
  });
});
