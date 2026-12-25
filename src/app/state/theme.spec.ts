import { TestBed } from '@angular/core/testing';
// @ts-expect-error The boot script is plain JavaScript, read here as text.
import boot from '../../../public/theme-boot.js' with { loader: 'text' };
import {
  COVER_KEY,
  DEFAULT_THEME,
  LEAVERS_KEY,
  LETTERING_KEY,
  MAGNETS_KEY,
  MOW_KEY,
  PITCH_LETTERING_KEY,
  SHIRTS_KEY,
  THEME_KEY,
  THEMES,
  ThemeStore,
} from './theme';

const root = document.documentElement;

function clear() {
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
  document.querySelector('meta[name="theme-color"]')?.remove();
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  document.head.append(meta);
}

function look() {
  return {
    theme: root.getAttribute('data-theme'),
    board: root.hasAttribute('data-board'),
    magnets: root.getAttribute('data-magnets'),
    cover: root.getAttribute('data-cover'),
    pitch: root.getAttribute('data-pitch-lettering'),
    lettering: root.getAttribute('data-lettering'),
    shirts: root.getAttribute('data-shirts'),
    mow: root.getAttribute('data-mow'),
    color: document.querySelector('meta[name="theme-color"]')!.getAttribute('content'),
  };
}

describe('ThemeStore', () => {
  beforeEach(clear);
  afterEach(clear);

  function start() {
    const store = TestBed.inject(ThemeStore);
    TestBed.tick();
    return store;
  }

  it('starts on the default, also when what is stored is unknown', () => {
    localStorage.setItem(THEME_KEY, 'neon');
    start();
    expect(look().theme).toBe(DEFAULT_THEME);
  });

  it('shows a look being tried without storing it, and goes back', () => {
    const store = start();
    store.tryOut('whiteboard', { magnets: 'each' });
    TestBed.tick();
    expect(look()).toMatchObject({ theme: 'whiteboard', board: true, magnets: 'each' });
    expect(localStorage.getItem(THEME_KEY)).toBeNull();

    store.goBack();
    TestBed.tick();
    expect(look().theme).toBe(DEFAULT_THEME);
  });

  it('stores the look once it is kept', () => {
    const store = start();
    store.tryOut('blackboard', { magnets: 'each' });
    store.keep();
    TestBed.tick();
    expect(store.trying()).toBeNull();
    expect(look()).toMatchObject({ theme: 'blackboard', magnets: 'each' });
    expect(localStorage.getItem(THEME_KEY)).toBe('blackboard');
    expect(localStorage.getItem(MAGNETS_KEY)).toBe('each');
  });

  it('ends the trial when the look in use is chosen again', () => {
    const store = start();
    store.pick('whiteboard', { magnets: 'one' });
    store.tryOut('whiteboard', { magnets: 'each' });
    expect(store.trying()).toMatchObject({ theme: 'whiteboard', magnets: 'each' });
    store.tryOut('whiteboard', { magnets: 'one' });
    expect(store.trying()).toBeNull();
  });

  it('keeps the magnets being tried when moving to another board', () => {
    const store = start();
    store.tryOut('whiteboard', { magnets: 'each' });
    store.tryOut('blackboard');
    expect(store.trying()).toMatchObject({ theme: 'blackboard', magnets: 'each' });
  });

  it('keeps the lettering of the pitch and of the rest apart, and only sets them on a board', () => {
    const store = start();
    store.pick('whiteboard');
    store.tryOut('whiteboard', { lettering: 'plain' });
    TestBed.tick();
    expect(look()).toMatchObject({ pitch: 'hand', lettering: 'plain' });
    expect(localStorage.getItem(LETTERING_KEY)).toBe('hand');

    store.keep();
    store.tryOut('groundsman');
    TestBed.tick();
    expect(look()).toMatchObject({ pitch: null, lettering: null });
    store.tryOut('blackboard');
    TestBed.tick();
    expect(look()).toMatchObject({ theme: 'blackboard', pitch: 'hand', lettering: 'plain' });
    expect(localStorage.getItem(LETTERING_KEY)).toBe('plain');
    expect(localStorage.getItem(PITCH_LETTERING_KEY)).toBe('hand');
  });

  it('places cover only on a board with a magnet for each player, and remembers where', () => {
    const store = start();
    store.pick('whiteboard', { magnets: 'each' });
    TestBed.tick();
    expect(look().cover).toBe('beside');
    store.tryOut('whiteboard', { cover: 'under' });
    TestBed.tick();
    expect(look().cover).toBe('under');
    expect(localStorage.getItem(COVER_KEY)).toBe('beside');
    store.keep();
    expect(localStorage.getItem(COVER_KEY)).toBe('under');

    store.pick('whiteboard', { magnets: 'one' });
    TestBed.tick();
    expect(look().cover).toBeNull();
    store.pick('groundsman', { shirts: 'each' });
    TestBed.tick();
    expect(look().cover).toBeNull();
    store.pick('blackboard', { magnets: 'each' });
    TestBed.tick();
    expect(look().cover).toBe('under');
  });

  it('follows a theme picked in another tab', () => {
    const store = start();
    localStorage.setItem(THEME_KEY, 'markerboard');
    localStorage.setItem(MAGNETS_KEY, 'each');
    window.dispatchEvent(new StorageEvent('storage', { key: THEME_KEY }));
    expect(store.theme().id).toBe('markerboard');
    expect(store.magnets()).toBe('each');
  });

  it('starts with a shirt for each position on stripes', () => {
    start();
    expect(look()).toMatchObject({ magnets: 'one', shirts: 'one', mow: 'stripes' });
  });

  it('keeps the shirts and the magnets apart', () => {
    const store = start();
    store.pick('whiteboard', { magnets: 'each' });
    store.pick('groundsman', { shirts: 'text', mow: 'checks' });
    TestBed.tick();
    expect(look()).toMatchObject({ magnets: 'one', shirts: 'text', mow: 'checks' });
    expect(localStorage.getItem(MAGNETS_KEY)).toBe('each');

    store.pick('blackboard');
    TestBed.tick();
    expect(look()).toMatchObject({ magnets: 'each', shirts: null, mow: null });
    expect(localStorage.getItem(SHIRTS_KEY)).toBe('text');
    expect(localStorage.getItem(MOW_KEY)).toBe('checks');
  });

  it('tries the mow without storing it, and follows one picked in another tab', () => {
    const store = start();
    store.tryOut('groundsman', { mow: 'checks' });
    TestBed.tick();
    expect(look().mow).toBe('checks');
    expect(localStorage.getItem(MOW_KEY)).toBeNull();
    store.goBack();
    TestBed.tick();
    expect(look().mow).toBe('stripes');

    localStorage.setItem(MOW_KEY, 'checks');
    window.dispatchEvent(new StorageEvent('storage', { key: MOW_KEY }));
    TestBed.tick();
    expect(look().mow).toBe('checks');
  });

  it('greys players who have left until told to hide them, whatever happens to the theme', () => {
    const store = start();
    expect(store.leavers()).toBe('grey');
    store.tryOut('whiteboard');
    store.setLeavers('hidden');
    expect(localStorage.getItem(LEAVERS_KEY)).toBe('hidden');
    store.goBack();
    expect(store.leavers()).toBe('hidden');
    store.pick('blackboard');
    expect(store.leavers()).toBe('hidden');

    localStorage.setItem(LEAVERS_KEY, 'grey');
    window.dispatchEvent(new StorageEvent('storage', { key: LEAVERS_KEY }));
    expect(store.leavers()).toBe('grey');
  });
});

describe('The script that sets the theme before the first paint', () => {
  beforeEach(clear);
  afterEach(clear);

  const cases = [
    [null, null],
    ['neon', 'each'],
    ['toString', null],
    ...THEMES.flatMap((t) => [
      [t.id, null],
      [t.id, 'one'],
      [t.id, 'each'],
    ]),
  ];

  it.each([
    ['plain', null],
    ['hand', 'plain'],
    ['neon', 'neon'],
    ['plain', 'plain'],
  ])('sets the same as the app for lettering %s on the pitch and %s elsewhere', (pitch, rest) => {
    localStorage.setItem(THEME_KEY, 'blackboard');
    localStorage.setItem(PITCH_LETTERING_KEY, pitch!);
    if (rest) localStorage.setItem(LETTERING_KEY, rest);
    new Function(boot)();
    const early = look();
    expect(early).toMatchObject({
      pitch: pitch === 'plain' ? 'plain' : 'hand',
      lettering: rest === 'plain' ? 'plain' : 'hand',
    });

    TestBed.inject(ThemeStore);
    TestBed.tick();
    expect(look()).toEqual(early);
  });

  it.each([
    ['one', 'checks'],
    ['each', 'stripes'],
    ['text', 'checks'],
    ['neon', 'neon'],
    [null, null],
  ])('sets the same as the app for shirts %s and mow %s', (shirts, mow) => {
    if (shirts) localStorage.setItem(SHIRTS_KEY, shirts);
    if (mow) localStorage.setItem(MOW_KEY, mow);
    new Function(boot)();
    const early = look();
    expect(early.shirts).toBe(shirts === 'each' || shirts === 'text' ? shirts : 'one');
    expect(early.mow).toBe(mow === 'checks' ? 'checks' : 'stripes');

    TestBed.inject(ThemeStore);
    TestBed.tick();
    expect(look()).toEqual(early);
  });

  it.each([
    ['whiteboard', 'each', 'under', 'under'],
    ['whiteboard', 'each', 'neon', 'beside'],
    ['whiteboard', 'one', 'under', null],
    ['groundsman', 'each', 'under', null],
  ])('sets the same as the app for %s, magnets %s and cover %s', (theme, magnets, cover, shown) => {
    localStorage.setItem(THEME_KEY, theme);
    localStorage.setItem(MAGNETS_KEY, magnets);
    localStorage.setItem(COVER_KEY, cover);
    new Function(boot)();
    const early = look();
    expect(early.cover).toBe(shown);

    TestBed.inject(ThemeStore);
    TestBed.tick();
    expect(look()).toEqual(early);
  });

  it.each(cases)('sets the same as the app for theme %s and magnets %s', (theme, magnets) => {
    if (theme) localStorage.setItem(THEME_KEY, theme);
    if (magnets) localStorage.setItem(MAGNETS_KEY, magnets);
    new Function(boot)();
    const early = look();
    expect(early.color).toMatch(/^#/);
    if (!THEMES.some((t) => t.id === theme)) expect(early.theme).toBe(DEFAULT_THEME);

    TestBed.inject(ThemeStore);
    TestBed.tick();
    expect(look()).toEqual(early);
  });
});
