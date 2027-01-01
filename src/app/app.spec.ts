import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { FICTIONAL_SAVE } from '../testing/fictional-save';
import { PlanStore, SAVE } from './state/plan-store';
import { COMING_SOON } from './ui/coming-soon';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear();
    // jsdom has no modal dialogs, and the tutorial is offered in one.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), { provide: SAVE, useValue: FICTIONAL_SAVE }],
    }).compileComponents();
  });

  it('shows the product name and the save in the rail', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.wordmark')?.textContent).toContain('Groundsman');
    expect(el.querySelector('.save')?.textContent).toContain('Harrowgate Town');
  });

  it('links every section from the phone tab bar', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const tabs = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.tabbar a')];
    expect(tabs.map((a) => [a.textContent?.trim(), a.getAttribute('href')])).toEqual([
      ['Depth', '/depth-chart'],
      ['Squad', '/squad'],
      ['Timeline', '/season-timeline'],
      ['Shortlist', '/shortlist'],
      ['Data', '/saves'],
    ]);
  });

  it.each([
    ['with a save', FICTIONAL_SAVE],
    ['before the first save', null],
  ])('lists the planned features, if any, as plain text %s', async (_, save) => {
    TestBed.overrideProvider(SAVE, { useValue: save });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.rail a[href="/squad"]').length).toBe(save ? 1 : 0);

    // With nothing planned there is no title over an empty list.
    expect(el.querySelector('.rail .soon-title')?.textContent).toBe(
      COMING_SOON.length ? 'Coming soon' : undefined,
    );
    expect([...el.querySelectorAll('.soon li')].map((li) => li.textContent?.trim())).toEqual(
      COMING_SOON.map((f) => f.name),
    );
    expect(el.querySelectorAll('.soon :is(a, button, [tabindex])').length).toBe(0);
  });

  it.each([
    ['with a save', FICTIONAL_SAVE, '/depth-chart'],
    ['before the first save', null, '/import'],
  ])('opens the first screen for an unknown address %s', async (_, save, url) => {
    TestBed.overrideProvider(SAVE, { useValue: save });
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/nothing/here');
    await fixture.whenStable();
    expect(router.url).toBe(url);
    expect((fixture.nativeElement as HTMLElement).querySelector('.page h1')).not.toBeNull();
  });

  it('shows the date of the data as it was recorded, west of Greenwich too', async () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const foot = (fixture.nativeElement as HTMLElement).querySelector('.rail-foot')!;
    expect(foot.textContent).toContain('Data as of 14 Aug 2026');
    vi.unstubAllEnvs();
  });

  it('says so when the date of the data is not known', async () => {
    const store = TestBed.inject(PlanStore);
    store.save.set({ ...store.save(), dataAsOf: '' });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Invalid Date');
  });

  it('closes the list of saves on Escape, also in Safari, which leaves a clicked button unfocused', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('.save')!.click();
    await fixture.whenStable();
    expect(el.querySelector('.switch-panel')).not.toBeNull();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(el.querySelector('.switch-panel')).toBeNull();
  });
});
