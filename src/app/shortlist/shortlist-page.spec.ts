import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { Player, SaveFile } from '../domain/models';
import { PlanStore, SAVE } from '../state/plan-store';

const mine: SaveFile = {
  ...FICTIONAL_SAVE,
  sample: undefined,
  shortlist: FICTIONAL_SAVE.shortlist.map((t) => ({
    ...t,
    club: 'Dunmore Rovers',
    clubContract: '2028-06-30',
  })),
};

describe('Shortlist', () => {
  let router: Router;
  let store: PlanStore;

  async function open() {
    const fixture = TestBed.createComponent(App);
    await router.navigateByUrl('/shortlist');
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const text = (el: Element | null) => el!.textContent!.replace(/\s+/g, ' ').trim();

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
    store.applyImport(mine, [], true);
  });

  afterEach(() => vi.restoreAllMocks());

  it('is in the nav and lists each target with his best fit', async () => {
    const { el } = await open();
    expect(text(el.querySelector('.nav a[aria-current="page"]'))).toBe('Shortlist');
    const rows = [...el.querySelectorAll('.sl-t tbody tr')].map(text);
    expect(rows.length).toBe(3);
    expect(rows[0]).toContain('Luca Haddad');
    expect(rows[0]).toContain('Dunmore Rovers');
    expect(rows[0]).toMatch(/at D \((CL|CR)\)$/);
  });

  it('shows where the selected target fits and who he pushes down', async () => {
    const { fixture, el } = await open();
    el.querySelectorAll<HTMLButtonElement>('.sl-pick')[1].click();
    await fixture.whenStable();
    const panel = el.querySelector('.sl-panel')!;
    expect(text(panel.querySelector('h2'))).toBe('Emil Strand');
    const fits = [...panel.querySelectorAll('.sl-fit')];
    expect(fits.length).toBeGreaterThan(0);
    for (const fit of fits) expect(fit.querySelectorAll('li.him').length).toBe(1);
    expect(text(panel)).toContain('Not counted: M (C)');
  });

  it('names the team of someone from outside the first', async () => {
    store.move('p07', 'dcl', 'dcl', 1);
    store.savePlayer({ ...store.byId().get('p07')!, team: 'u21' });
    const { el } = await open();
    const teams = [...el.querySelectorAll('.sl-panel .sl-depth small')].map(text);
    expect(teams).toEqual(['U21']);
  });

  it('signs a target into the squad, keeping his places in the plan', async () => {
    const { fixture, el } = await open();
    const haddad = store.shortlist()[0];
    store.move(haddad.id, null, 'dcl', 0);
    el.querySelector<HTMLButtonElement>('.sl-panel .btn.primary')!.click();
    await fixture.whenStable();
    const date = el.querySelector<HTMLInputElement>('.sl-panel .sl-sign input')!;
    expect(date.value).toBe('2030-06-30');
    el.querySelector<HTMLFormElement>('.sl-panel .sl-sign')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    const signed = store.save().players.find((p) => p.id === haddad.id)!;
    expect(signed).toMatchObject({ added: true, contractExpires: '2030-06-30' });
    expect(signed.target).toBeUndefined();
    expect(signed.club).toBeUndefined();
    expect(store.shortlist().some((t) => t.id === haddad.id)).toBe(false);
    expect(store.plan().slots['dcl'][0]).toBe(haddad.id);
    expect(store.notice()).toBe('L. Haddad signed and added to the squad');
  });

  it("doesn't sign a target on a date that can't be right", async () => {
    const { fixture, el } = await open();
    const press = () =>
      el.querySelector<HTMLFormElement>('.sl-panel .sl-sign')!.dispatchEvent(new Event('submit'));
    el.querySelector<HTMLButtonElement>('.sl-panel .sl-act .primary')!.click();
    await fixture.whenStable();
    const date = el.querySelector<HTMLInputElement>('.sl-panel .sl-sign input')!;
    date.value = '0030-06-30';
    date.dispatchEvent(new Event('input'));
    press();
    await fixture.whenStable();
    expect(store.shortlist().length).toBe(3);
    expect(date.value).toBe('0030-06-30');

    date.value = '2030-06-30';
    date.dispatchEvent(new Event('input'));
    press();
    await fixture.whenStable();
    expect(store.save().players.at(-1)!.contractExpires).toBe('2030-06-30');
  });

  it('takes a target off the shortlist and the plan, with undo', async () => {
    const { fixture, el } = await open();
    const haddad = store.shortlist()[0];
    store.move(haddad.id, null, 'dcl', 0);
    el.querySelector<HTMLButtonElement>('.sl-panel .text-btn.danger')!.click();
    await fixture.whenStable();
    expect(store.shortlist().length).toBe(2);
    expect(store.placedIds().has(haddad.id)).toBe(false);
    store.undo()!();
    expect(store.shortlist().length).toBe(3);
    expect(store.placedIds().has(haddad.id)).toBe(true);
  });

  it('adds a target from the edit sheet, with his club and contract', async () => {
    const { fixture, el } = await open();
    el.querySelector<HTMLButtonElement>('.sl-tools .btn.primary')!.click();
    await fixture.whenStable();
    const sheet = el.querySelector('dialog.editor')!;
    expect(text(sheet.querySelector('#editor-title'))).toBe('Add a target');
    expect(sheet.querySelector('#ef-status')).toBeNull();
    const type = (sel: string, value: string) => {
      const input = sheet.querySelector<HTMLInputElement>(sel)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    type('#ef-name', 'Noel Ferris');
    type('#ef-age', '26');
    type('#ef-club', 'Harbour City');
    type('#ef-contract', '2029-06-30');
    [...sheet.querySelectorAll<HTMLButtonElement>('.pos-spots button')]
      .find((b) => b.textContent!.includes('ST'))!
      .click();
    await fixture.whenStable();
    sheet.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    const added = store.shortlist().at(-1)!;
    expect(added).toMatchObject({
      name: 'Noel Ferris',
      target: true,
      club: 'Harbour City',
      clubContract: '2029-06-30',
    });
    expect(added.contractExpires).toBeUndefined();
    expect(store.save().players.some((p) => p.name === 'Noel Ferris')).toBe(false);
  });

  it('invites a first target when the shortlist is empty', async () => {
    store.applyImport({ ...mine, id: 'empty', shortlist: [] }, [], true);
    const { el } = await open();
    expect(text(el.querySelector('.sl-empty h2'))).toBe('No targets yet');
    for (const place of ['.sl-tools', '.sl-empty']) {
      expect(el.querySelector(`${place} a.btn`)?.getAttribute('href')).toBe('/import?as=shortlist');
    }
  });

  describe('sorting, filters and details', () => {
    const base = mine.shortlist[0];
    const target = (id: string, name: string, over: Partial<Player>): Player => ({
      ...base,
      id,
      name,
      ...over,
    });
    const targets = [
      target('a', 'Milo Brandt', {
        age: 24,
        positions: { ST: 4, DC: 2 },
        ability: 3,
        potential: 3.5,
        potentialMax: 4.5,
        priority: 'low',
      }),
      target('b', 'Aron Vask', {
        age: 19,
        positions: { DC: 4, DM: 3 },
        ability: 2.5,
        potential: 4,
      }),
      target('c', 'Zeno Carlin', {
        age: 30,
        positions: { GK: 4 },
        ability: 4,
        potential: 4,
        priority: 'high',
        askingPrice: '€3M - €4.2M',
        wage: '€25K p/w',
        note: 'Free in June.\nAsk about the clause.',
      }),
      target('d', 'Pim Oster', {
        age: 24,
        positions: { MC: 4 },
        ability: 3,
        potential: 3.5,
        priority: 'medium',
      }),
    ];

    const names = (el: HTMLElement) =>
      [...el.querySelectorAll('.sl-t tbody .nm')].map((n) => text(n).split(' ')[0]);
    const header = (el: HTMLElement, label: string) =>
      [...el.querySelectorAll<HTMLElement>('.sl-t thead th')].find((h) => text(h) === label)!;

    async function openTargets() {
      store.applyImport({ ...mine, id: 'tools', shortlist: targets }, [], true);
      const page = await open();
      const { fixture, el } = page;
      return {
        ...page,
        sortBy: async (label: string) => {
          header(el, label).querySelector('button')!.click();
          await fixture.whenStable();
          return names(el);
        },
        choose: async (selector: string, value: string) => {
          const select = el.querySelector<HTMLSelectElement>(selector)!;
          select.value = value;
          select.dispatchEvent(new Event('change'));
          await fixture.whenStable();
          return names(el);
        },
        group: async (label: string) => {
          [...el.querySelectorAll('.sl-filters .group-filter label')]
            .find((l) => text(l) === label)!
            .querySelector('input')!
            .click();
          await fixture.whenStable();
          return names(el);
        },
        press: async (selector: string) => {
          el.querySelector<HTMLButtonElement>(selector)!.click();
          await fixture.whenStable();
        },
      };
    }

    it('sorts by a header, reverses it, then goes back to the order added', async () => {
      const { el, sortBy } = await openTargets();
      expect(names(el)).toEqual(['Milo', 'Aron', 'Zeno', 'Pim']);
      expect(el.querySelector('.sl-t [aria-sort]')).toBeNull();
      expect(await sortBy('Target')).toEqual(['Aron', 'Milo', 'Pim', 'Zeno']);
      expect(header(el, 'Target').getAttribute('aria-sort')).toBe('ascending');
      expect(await sortBy('Target')).toEqual(['Zeno', 'Pim', 'Milo', 'Aron']);
      expect(header(el, 'Target').getAttribute('aria-sort')).toBe('descending');
      expect(await sortBy('Target')).toEqual(['Milo', 'Aron', 'Zeno', 'Pim']);
      expect(el.querySelector('.sl-t [aria-sort]')).toBeNull();
    });

    it('sorts positions down the pitch and numbers highest first', async () => {
      const { el, sortBy } = await openTargets();
      expect(await sortBy('Position')).toEqual(['Zeno', 'Aron', 'Pim', 'Milo']);
      expect(await sortBy('Age')).toEqual(['Zeno', 'Milo', 'Pim', 'Aron']);
      expect(header(el, 'Age').getAttribute('aria-sort')).toBe('descending');
      expect(await sortBy('Age')).toEqual(['Aron', 'Milo', 'Pim', 'Zeno']);
      expect(await sortBy('Abl')).toEqual(['Zeno', 'Milo', 'Pim', 'Aron']);
      expect(await sortBy('Pot')).toEqual(['Aron', 'Zeno', 'Milo', 'Pim']);
      expect(await sortBy('Pot')).toEqual(['Pim', 'Milo', 'Aron', 'Zeno']);
    });

    it('keeps targets without a priority last in both directions', async () => {
      const { sortBy } = await openTargets();
      expect(await sortBy('Priority')).toEqual(['Zeno', 'Pim', 'Milo', 'Aron']);
      expect(await sortBy('Priority')).toEqual(['Milo', 'Pim', 'Zeno', 'Aron']);
    });

    it('shares its order with the phone select', async () => {
      const { el, sortBy, choose } = await openTargets();
      expect(await choose('#sl-sort', 'age:1')).toEqual(['Aron', 'Milo', 'Pim', 'Zeno']);
      expect(header(el, 'Age').getAttribute('aria-sort')).toBe('ascending');
      expect(text(el.querySelector('.sl-card .nm'))).toBe('Aron Vask');
      await sortBy('Target');
      expect(el.querySelector<HTMLSelectElement>('#sl-sort')!.value).toBe('name:1');
      expect(await choose('#sl-sort', '')).toEqual(['Milo', 'Aron', 'Zeno', 'Pim']);
    });

    it('filters by any position played well enough', async () => {
      const { el, group } = await openTargets();
      expect(await group('Defenders')).toEqual(['Aron']);
      expect(await group('Midfielders')).toEqual(['Aron', 'Pim']);
      expect(text(el.querySelector('.sl-hint'))).toContain('2 of 4 targets');
      expect(await group('GK')).toEqual(['Zeno']);
      expect(await group('Forwards')).toEqual(['Milo']);
      expect(await group('All')).toHaveLength(4);
      expect(text(el.querySelector('.sl-hint'))).toMatch(/^4 targets/);
    });

    it('filters by age in the season shown', async () => {
      const { fixture, el, choose } = await openTargets();
      expect(await choose('#sl-max-age', '24')).toEqual(['Milo', 'Aron', 'Pim']);
      store.setSeason(store.baseSeason() + 1);
      await fixture.whenStable();
      expect(names(el)).toEqual(['Aron']);
    });

    it('filters by ability and by the top of the potential range', async () => {
      const { choose } = await openTargets();
      expect(await choose('#sl-min-ability', '3')).toEqual(['Milo', 'Zeno', 'Pim']);
      expect(await choose('#sl-min-potential', '4')).toEqual(['Milo', 'Zeno']);
      expect(await choose('#sl-min-ability', '')).toEqual(['Milo', 'Aron', 'Zeno']);
    });

    it('says when nothing matches and clears the filters', async () => {
      const { el, choose, group, press } = await openTargets();
      await group('GK');
      expect(await choose('#sl-max-age', '18')).toEqual([]);
      expect(text(el.querySelector('.sl-nomatch'))).toContain('No targets match these filters.');
      expect(el.querySelector('.sl-t, .sl-cards, .sl-panel, .sl-empty')).toBeNull();
      await press('.sl-nomatch .text-btn');
      expect(names(el)).toHaveLength(4);
      expect(el.querySelector<HTMLSelectElement>('#sl-max-age')!.value).toBe('');
      expect(el.querySelector('.sl-filters .text-btn')).toBeNull();
    });

    it('moves off a target that is filtered out, dropping its card and signing form', async () => {
      const { fixture, el, group } = await openTargets();
      el.querySelectorAll<HTMLButtonElement>('.sl-card-btn')[2].click();
      await fixture.whenStable();
      el.querySelector<HTMLButtonElement>('.sl-panel .btn.primary')!.click();
      await fixture.whenStable();
      expect(text(el.querySelector('.sl-panel h2'))).toBe('Zeno Carlin');
      expect(el.querySelectorAll('.sl-sign')).toHaveLength(2);

      await group('Midfielders');
      expect(text(el.querySelector('.sl-panel h2'))).toBe('Aron Vask');
      expect(el.querySelector('.sl-sign, .sl-card-body')).toBeNull();
      await group('All');
      expect(el.querySelector('.sl-sign, .sl-card-body')).toBeNull();
    });

    it('keeps the target being signed selected when the order changes', async () => {
      const { el, press, sortBy } = await openTargets();
      await press('.sl-panel .btn.primary');
      await sortBy('Target');
      expect(text(el.querySelector('.sl-panel h2'))).toBe('Milo Brandt');
      expect(el.querySelector('.sl-panel .sl-sign')).not.toBeNull();
    });

    it('shows priority, price, wage and note, and leaves out what is not set', async () => {
      const { fixture, el } = await openTargets();
      const priorities = [...el.querySelectorAll('.sl-t tbody .sl-prio')].map(text);
      expect(priorities).toEqual(['Low', '–', 'High', 'Medium']);
      expect([...el.querySelectorAll('.sl-card .sl-prio')].map(text)).toEqual([
        'Low priority',
        'High priority',
        'Medium priority',
      ]);

      const terms = () => [...el.querySelectorAll('.sl-panel .sl-terms dt')].map(text);
      expect(terms()).toEqual(['Priority']);
      el.querySelectorAll<HTMLButtonElement>('.sl-card-btn')[2].click();
      await fixture.whenStable();
      expect(terms()).toEqual(['Priority', 'Asking price', 'Wage', 'Note']);
      expect(el.querySelector('.sl-panel .note dd')!.textContent).toBe(
        'Free in June.\nAsk about the clause.',
      );
      expect(text(el.querySelector('.sl-card-body .sl-terms'))).toContain('€25K p/w');
      el.querySelectorAll<HTMLButtonElement>('.sl-pick')[1].click();
      await fixture.whenStable();
      expect(el.querySelector('.sl-panel .sl-terms')).toBeNull();
    });
  });

  it('keeps the focus on the page when the pressed button goes away', async () => {
    // jsdom lays nothing out, so it never says which of the two copies of the details is on screen.
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.closest('.sl-panel');
    });
    const { fixture, el } = await open();
    const notice = el.querySelector('.sl-notice');
    const press = async (selector: string) => {
      const button = el.querySelector<HTMLElement>(selector)!;
      button.focus();
      button.click();
      await fixture.whenStable();
    };

    await press('.sl-panel .sl-act .primary');
    await press('.sl-panel .sl-sign button[type="button"]');
    const signed = el.querySelector('.sl-panel .sl-act .primary');
    expect(text(signed)).toBe('Signed');
    expect(document.activeElement).toBe(signed);

    await press('.sl-panel .sl-act .primary');
    await press('.sl-panel .sl-sign .primary');
    expect(text(notice)).toContain('signed and added to the squad');
    expect(document.activeElement).toBe(notice);
    await press('.sl-notice .text-btn');
    expect(document.activeElement).toBe(notice);

    for (const target of store.shortlist().slice(1)) store.removeTarget(target.id);
    await fixture.whenStable();
    await press('.sl-panel .danger');
    expect(el.querySelector('.sl-empty')).not.toBeNull();
    expect(document.activeElement).toBe(notice);
  });
});
