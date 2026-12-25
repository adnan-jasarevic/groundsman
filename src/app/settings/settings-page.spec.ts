import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { SAVE } from '../state/plan-store';
import { DEFAULT_THEME, LEAVERS_KEY, THEME_KEY, THEMES, ThemeId } from '../state/theme';

describe('Settings', () => {
  const root = document.documentElement;

  async function open(save: typeof FICTIONAL_SAVE | null = FICTIONAL_SAVE) {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), { provide: SAVE, useValue: save }],
    });
    const fixture = TestBed.createComponent(App);
    document.body.append(fixture.nativeElement);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/settings');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, router, el };
  }

  type Opened = Awaited<ReturnType<typeof open>>;

  async function choose({ fixture, el }: Opened, name: string, value: string) {
    el.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!.click();
    await fixture.whenStable();
  }

  async function press({ fixture, el }: Opened, text: string) {
    const button = [...el.querySelectorAll<HTMLButtonElement>('.try-bar button')].find(
      (b) => b.textContent === text,
    )!;
    button.click();
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    // jsdom has no modal dialogs, and the tutorial is offered in one.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
  });
  afterEach(() => {
    localStorage.clear();
    for (const name of [
      'data-theme',
      'data-board',
      'data-magnets',
      'data-cover',
      'data-pitch-lettering',
      'data-lettering',
      'data-shirts',
      'data-mow',
    ])
      root.removeAttribute(name);
  });

  it.each([
    ['with a save', FICTIONAL_SAVE],
    ['before the first save', null],
  ])('is one press away on the gear %s', async (_, save) => {
    const { el, router } = await open(save);
    expect(router.url).toBe('/settings');
    const gear = el.querySelector('.rail > .rail-gear')!;
    expect(gear.getAttribute('href')).toBe('/settings');
    expect(gear.getAttribute('aria-label')).toBe('Settings');
  });

  it('offers every theme with a preview in its own look', async () => {
    const { el } = await open();
    const cards = [...el.querySelectorAll('.theme-cards .theme-card')];
    expect(cards.map((c) => c.querySelector('.theme-name')!.textContent)).toEqual(
      THEMES.map((t) => t.name),
    );
    expect(cards.map((c) => c.querySelector('.tp')!.getAttribute('data-theme'))).toEqual(
      THEMES.map((t) => t.id),
    );
    const checked = el.querySelector<HTMLInputElement>('input[name="theme"]:checked')!;
    expect(checked.value).toBe(DEFAULT_THEME);
  });

  it('tries a theme on other screens too, and goes back', async () => {
    const app = await open();
    await choose(app, 'theme', 'whiteboard');
    expect(root.dataset['theme']).toBe('whiteboard');
    expect(app.el.querySelector('.try-text')!.textContent).toContain(
      `Trying ${THEMES.find((t) => t.id === 'whiteboard')!.name}`,
    );

    await app.router.navigateByUrl('/squad');
    await app.fixture.whenStable();
    expect(root.dataset['theme']).toBe('whiteboard');
    expect(localStorage.getItem(THEME_KEY)).toBeNull();

    await press(app, 'Go back');
    expect(root.dataset['theme']).toBe(DEFAULT_THEME);
    expect(app.el.querySelector('.try-text')).toBeNull();
  });

  it('offers the magnets only under a board, and keeps the choice between boards', async () => {
    const app = await open();
    const magnets = () => [...app.el.querySelectorAll<HTMLInputElement>('input[name="magnets"]')];
    for (const t of THEMES) {
      await choose(app, 'theme', t.id);
      expect(magnets().length, t.id).toBe(t.board ? 2 : 0);
    }
    const [first, second] = THEMES.filter((t) => t.board).map((t): ThemeId => t.id);
    await choose(app, 'theme', first);
    await choose(app, 'magnets', 'each');
    await choose(app, 'theme', second);
    expect(magnets().find((m) => m.checked)!.value).toBe('each');
    expect(magnets()[0].closest('.theme-item')!.querySelector('input')!.value).toBe(second);
  });

  it('offers where cover goes only with a magnet for each player', async () => {
    const app = await open();
    const radios = () => app.el.querySelectorAll('input[name="cover"]').length;
    await choose(app, 'theme', 'markerboard');
    expect(radios()).toBe(0);
    await choose(app, 'magnets', 'each');
    expect(radios()).toBe(2);
    await choose(app, 'cover', 'under');
    for (const el of [root, ...app.el.querySelectorAll<HTMLElement>('.tp[data-board]')])
      expect(el.dataset['cover']).toBe('under');

    await press(app, 'Use this theme');
    expect(localStorage.getItem('groundsman.cover')).toBe('under');
    await choose(app, 'magnets', 'one');
    expect(radios()).toBe(0);
  });

  it('offers lettering for the pitch and for the rest under a board, each on its own', async () => {
    const app = await open();
    const radios = (name: string) => app.el.querySelectorAll(`input[name="${name}"]`).length;
    expect(radios('pitchLettering') + radios('lettering')).toBe(0);
    await choose(app, 'theme', 'markerboard');
    expect([radios('pitchLettering'), radios('lettering')]).toEqual([2, 2]);
    await choose(app, 'lettering', 'plain');
    const looks = [root, ...app.el.querySelectorAll<HTMLElement>('.tp[data-board]')];
    for (const el of looks) {
      expect(el.dataset).toMatchObject({ pitchLettering: 'hand', lettering: 'plain' });
    }

    await press(app, 'Use this theme');
    expect(localStorage.getItem('groundsman.lettering')).toBe('plain');
    expect(localStorage.getItem('groundsman.pitchLettering')).toBe('hand');
  });

  it('offers shirts and the mow under Groundsman only, and shows them in its preview', async () => {
    const app = await open();
    const radios = (name: string) => app.el.querySelectorAll(`input[name="${name}"]`).length;
    expect([radios('shirts'), radios('mow')]).toEqual([3, 2]);
    await choose(app, 'shirts', 'text');
    await choose(app, 'mow', 'checks');
    for (const el of [root, app.el.querySelector<HTMLElement>('.tp:not([data-board])')!]) {
      expect(el.dataset).toMatchObject({ shirts: 'text', mow: 'checks' });
    }
    expect(app.el.querySelector('.tp:not([data-board]) .tp-mag')).toBeNull();

    await press(app, 'Use this theme');
    expect(localStorage.getItem('groundsman.shirts')).toBe('text');
    expect(localStorage.getItem('groundsman.mow')).toBe('checks');
    await choose(app, 'theme', 'whiteboard');
    expect([radios('shirts'), radios('mow')]).toEqual([0, 0]);
  });

  it('stores how players who have left are shown at once, for every theme', async () => {
    const app = await open();
    const checked = () =>
      app.el.querySelector<HTMLInputElement>('input[name="leavers"]:checked')!.value;
    expect(checked()).toBe('grey');
    await choose(app, 'leavers', 'hidden');
    expect(localStorage.getItem(LEAVERS_KEY)).toBe('hidden');
    expect(app.el.querySelector('.try-text')).toBeNull();
    for (const t of THEMES) {
      await choose(app, 'theme', t.id);
      expect(checked(), t.id).toBe('hidden');
    }
  });

  it('keeps the theme and the magnets once they are used', async () => {
    const app = await open();
    await choose(app, 'theme', 'blackboard');
    await choose(app, 'magnets', 'each');
    expect(root.dataset['magnets']).toBe('each');

    await press(app, 'Use this theme');
    expect(app.el.querySelector('.try-text')).toBeNull();
    expect(localStorage.getItem(THEME_KEY)).toBe('blackboard');
    const card = app.el
      .querySelector('input[name="theme"][value="blackboard"]')!
      .closest('.theme-card')!;
    expect(card.textContent).toContain('In use');
    await new Promise((done) => setTimeout(done));
    expect((document.activeElement as HTMLInputElement).value).toBe('blackboard');
  });
});
