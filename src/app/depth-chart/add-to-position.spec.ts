import { TestBed } from '@angular/core/testing';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { PlanStore, SAVE } from '../state/plan-store';
import { ThemeStore } from '../state/theme';
import { AddToPosition } from './add-to-position';

describe('Add to a position', () => {
  let store: PlanStore;

  async function open(slotId: string) {
    const fixture = TestBed.createComponent(AddToPosition);
    store.addingTo.set(slotId);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const names = (el: Element) =>
    [...el.querySelectorAll('.add-row strong')].map((n) => n.textContent);

  beforeEach(() => {
    localStorage.clear();
    // jsdom has no modal dialogs.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
    TestBed.configureTestingModule({
      imports: [AddToPosition],
      providers: [{ provide: SAVE, useValue: FICTIONAL_SAVE }],
    });
    store = TestBed.inject(PlanStore);
  });

  it('lists who knows the position first, says where they are, and leaves out who is already there', async () => {
    const { el } = await open('aml');
    const [can, others] = [...el.querySelectorAll('section')];
    expect(names(can)).toEqual(['Iker Salazar', 'Yuto Sato', 'Wale Oyelaran']);
    expect(can.querySelectorAll('small')[1].textContent).toBe('Competent · AM (R) starter');
    expect(names(others)).not.toContain('Karim Diallo');
    expect(el.querySelector('.editor-head p')!.textContent).toMatch(/^Goes in as 3rd choice/);
  });

  it('lists the first team before the others, and names the team of those', async () => {
    const save = store.save();
    const teams: Record<string, 'u21' | 'u18'> = { p17: 'u18', p22: 'u21' };
    store.save.set({
      ...save,
      players: save.players.map((p) => (teams[p.id] ? { ...p, team: teams[p.id] } : p)),
    });
    const { el } = await open('aml');
    const [can] = [...el.querySelectorAll('section')];
    expect(names(can)).toEqual(['Iker Salazar', 'Wale Oyelaran', 'Yuto Sato']);
    expect([...can.querySelectorAll('small')].map((s) => s.textContent)).toEqual([
      'Natural · Shortlist',
      'Competent · U21 · Bench',
      'Competent · U18 · Bench',
    ]);
  });

  it('finds a player without the accents and adds them, keeping their other places', async () => {
    const { el, fixture } = await open('aml');
    const input = el.querySelector('input')!;
    input.value = 'daniel';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(names(el)).toEqual(['Dániel Varga']);
    el.querySelector<HTMLButtonElement>('.add-row')!.click();
    await fixture.whenStable();
    expect(store.plan().slots['aml'][2]).toBe('p07');
    expect(store.plan().slots['dcl']).toContain('p07');
    expect(store.addingTo()).toBeNull();
  });

  it('finds a player by their name on the pitch too', async () => {
    store.savePlayer({ ...store.byId().get('p07')!, known: 'Dani V' });
    const { el, fixture } = await open('aml');
    const input = el.querySelector('input')!;
    for (const query of ['dani v', 'varga']) {
      input.value = query;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(names(el)).toEqual(['Dániel Varga']);
    }
  });

  it('names a hidden player it moves down or out, and offers nobody hidden', async () => {
    TestBed.inject(ThemeStore).setLeavers('hidden');
    store.setSeason(2027);
    store.openAdd('dcr', 0);
    const { el, fixture } = await open('dcr');
    const says = () => el.querySelector('.editor-head p')!.textContent;
    expect(says()).toMatch(/^All 3 tiers are taken, so M\. Rossi \(hidden\) drops out\. /);
    expect(says()).toContain('M. Hallström (hidden) moves to backup.');
    expect(names(el)).not.toContain('George Abbot');
    store.setSeason(2026);
    await fixture.whenStable();
    expect(names(el)).toContain('George Abbot');
    expect(says()).not.toContain('hidden');
  });

  it('names the open tier it fills: the first one, or the one that was picked', async () => {
    store.move('p19', 'aml', 'aml', 2);
    const { el, fixture } = await open('aml');
    const says = () => el.querySelector('.editor-head p')!.textContent;
    expect(says()).toMatch(/^Goes in as starter/);
    store.openAdd('dl', 2);
    await fixture.whenStable();
    expect(says()).toMatch(/^Goes in as 3rd choice/);
    el.querySelector<HTMLButtonElement>('.add-row')!.click();
    expect(store.plan().slots['dl'].length).toBe(3);
    expect(store.plan().slots['dl'][2]).not.toBe('');
    expect(store.addingTier()).toBeNull();
  });

  it('says who drops out of a full position', async () => {
    const { el } = await open('st');
    expect(el.querySelector('.editor-head p')!.textContent).toContain(
      'All 3 tiers are taken, so H. Byrne drops out.',
    );
  });

  it('uses an open tier above before a hidden player drops out', async () => {
    store.move('p25', 'dcr', null, 0);
    store.move('p06', 'dcr', 'dcr', 2);
    TestBed.inject(ThemeStore).setLeavers('hidden');
    store.setSeason(2027);
    store.openAdd('dcr', 2);
    const { el, fixture } = await open('dcr');
    expect(store.plan().slots['dcr']).toEqual(['', 'p08', 'p06']);
    expect(el.querySelector('.editor-head p')!.textContent).toMatch(/^Goes in as starter\. Anyone/);
    el.querySelector<HTMLButtonElement>('.add-row')!.click();
    await fixture.whenStable();
    expect(store.plan().slots['dcr'].slice(1)).toEqual(['p08', 'p06']);
    expect(store.notice()).toContain('D (CR), starter');
  });
});
