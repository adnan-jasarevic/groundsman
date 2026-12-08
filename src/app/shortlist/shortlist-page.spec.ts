import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { SaveFile } from '../domain/models';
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

  it('is in the nav and lists each target with his best fit', async () => {
    const { el } = await open();
    expect(text(el.querySelector('.nav a[aria-current="page"]'))).toBe('Shortlist');
    const rows = [...el.querySelectorAll('.sl-t tbody tr')].map(text);
    expect(rows.length).toBe(3);
    expect(rows[0]).toContain('Luca Haddad');
    expect(rows[0]).toContain('Dunmore Rovers');
    expect(rows[0]).toMatch(/at D \(C\) (left|right)$/);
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
    el.querySelector<HTMLButtonElement>('.sl-tools .btn')!.click();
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
  });
});
