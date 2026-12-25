import { version } from '../../../package.json';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { SaveFile } from '../domain/models';
import { PlanStore, SAVE } from '../state/plan-store';
import { GUIDE, SCREEN_HELP } from './help-content';

const mine: SaveFile = { ...FICTIONAL_SAVE, sample: undefined };

/** Every screen of the app, which is every route with a page apart from the guide's own. */
const screens = routes
  .filter((r) => (r.component || r.loadComponent) && !r.path!.startsWith('guide'))
  .map((r) => r.path!);

describe('Help', () => {
  let router: Router;

  async function open(url: string) {
    const fixture = TestBed.createComponent(App);
    await router.navigateByUrl(url);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => {
    localStorage.clear();
    // jsdom has no modal dialogs; enough of one for the flow.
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
    TestBed.inject(PlanStore).applyImport(mine, [], true);
  });

  it('has a topic for every screen, and the guide covers them all', () => {
    expect(screens.length).toBeGreaterThan(0);
    for (const path of screens) {
      expect(SCREEN_HELP[path]?.id, `help for /${path}`).toBe(path);
      expect(GUIDE, `guide section for /${path}`).toContain(SCREEN_HELP[path]);
    }
    expect(Object.keys(SCREEN_HELP).sort()).toEqual([...screens].sort());
  });

  it.each(screens)('opens the help for /%s from its title', async (path) => {
    const { fixture, el } = await open(`/${path}`);
    const button = el.querySelector<HTMLButtonElement>('.topbar .help-btn');
    expect(button?.getAttribute('aria-label')).toBe(`Help: ${SCREEN_HELP[path].title}`);

    button!.click();
    await fixture.whenStable();
    const dialog = el.querySelector<HTMLDialogElement>('dialog.help')!;
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('#help-title')?.textContent).toBe(SCREEN_HELP[path].title);
    expect(dialog.querySelector('a.btn')?.getAttribute('href')).toBe(`/guide#${path}`);
  });

  it('closes the panel and empties it', async () => {
    const { fixture, el } = await open('/squad');
    el.querySelector<HTMLButtonElement>('.help-btn')!.click();
    await fixture.whenStable();

    el.querySelector<HTMLButtonElement>('dialog.help .icon-btn')!.click();
    await fixture.whenStable();
    const dialog = el.querySelector<HTMLDialogElement>('dialog.help')!;
    expect(dialog.open).toBe(false);
    expect(dialog.querySelector('#help-title')).toBeNull();
  });

  it('shows every topic on the guide page, linked from the contents', async () => {
    const { el } = await open('/guide');
    const links = [...el.querySelectorAll('.guide-toc a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['#tutorial', ...GUIDE.map((t) => `#${t.id}`)]);
    for (const t of GUIDE) {
      expect(el.querySelector(`#${t.id} h2`)?.textContent).toBe(t.title);
    }
    expect(el.querySelector('.guide-text > :last-child')?.textContent).toContain(
      'not affiliated with or endorsed by',
    );
    expect(el.querySelector('.guide-note span')?.textContent).toContain(`Version ${version}`);
    expect(el.querySelector('.rail a[href="/guide"]')?.getAttribute('aria-current')).toBe('page');
  });

  it('closes the panel when the screen it is about is left', async () => {
    const { el, fixture } = await open('/squad');
    el.querySelector<HTMLButtonElement>('.help-btn')!.click();
    await vi.waitFor(() => expect(el.querySelector('#help-title')?.textContent).toBe('Squad'));
    await router.navigateByUrl('/saves');
    await fixture.whenStable();
    expect(el.querySelector('#help-title')).toBeNull();
  });
});
