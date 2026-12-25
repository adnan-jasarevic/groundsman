import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { FICTIONAL_SAVE } from '../testing/fictional-save';
import { SAVE } from './state/plan-store';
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
  ])('lists the planned features as plain text %s', async (_, save) => {
    TestBed.overrideProvider(SAVE, { useValue: save });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.rail a[href="/squad"]').length).toBe(save ? 1 : 0);

    const list = el.querySelector('.rail .soon ul')!;
    const label = el.querySelector(`#${list.getAttribute('aria-labelledby')}`);
    expect(label?.textContent).toBe('Coming soon');
    expect([...list.querySelectorAll('li')].map((li) => li.textContent?.trim())).toEqual(
      COMING_SOON.map((f) => f.name),
    );
    expect(el.querySelectorAll('.soon :is(a, button, [tabindex])').length).toBe(0);
  });
});
