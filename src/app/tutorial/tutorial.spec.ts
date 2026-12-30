import { Location } from '@angular/common';
import { inject } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { SaveFile } from '../domain/models';
import { closePad, forgetRefused, padOpen } from '../state/browser-storage';
import { PlanStore, SAVE } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { ThemeStore } from '../state/theme';
import { PARTS } from './parts';
import { SAMPLE_SAVE } from './sample-squad';
import { APP_VERSION, SEEN_VERSION_KEY, WhatsNewStore } from '../whats-new/whats-new-store';
import { TUTORIAL_KEY, TutorialStore } from './tutorial-store';

const mine: SaveFile = { ...FICTIONAL_SAVE, id: 'mine', name: 'My save', sample: undefined };

/** Everything in the browser except what the tutorial remembers about itself. */
function stored(): string {
  const all: Record<string, string> = { ...localStorage };
  delete all[TUTORIAL_KEY];
  return JSON.stringify(Object.entries(all).sort());
}
const progress = () => JSON.parse(localStorage.getItem(TUTORIAL_KEY) ?? '{}');

describe('Tutorial', () => {
  let fixture: ComponentFixture<App>;
  let el: HTMLElement;
  let store: PlanStore;

  /** Opens the app afresh, as a reload would. */
  async function openApp(url = '/', save: SaveFile | null = null) {
    fixture?.destroy();
    TestBed.resetTestingModule();
    closePad();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        { provide: SAVE, useFactory: () => save ?? inject(SaveLibrary).active() },
      ],
    });
    store = TestBed.inject(PlanStore);
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement;
    document.body.append(el);
    const router = TestBed.inject(Router);
    // So that the browser's Back is heard, as in the running app.
    router.setUpLocationChangeListener();
    await router.navigateByUrl(url);
    await fixture.whenStable();
  }

  async function withSave(url = '/depth-chart') {
    await openApp();
    store.applyImport(mine, [], true);
    await fixture.whenStable();
    await openApp(url);
    expect(store.save().id).toBe('mine');
  }

  const url = () => TestBed.inject(Router).url;
  const title = () => el.querySelector('.card #tutorial-title')?.textContent;
  const button = (text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('app-tutorial button')].find((b) =>
      b.textContent!.trim().startsWith(text),
    );

  async function shows(expected: string) {
    await vi.waitFor(() => {
      expect(title()).toBe(expected);
      expect(el.querySelector('.card')!.classList).not.toContain('off');
    });
  }
  async function closed(at: string) {
    await vi.waitFor(() => {
      expect(el.querySelector('.card')).toBeNull();
      expect(padOpen()).toBe(false);
      expect(url()).toBe(at);
    });
    await fixture.whenStable();
  }
  async function play(part = 'start', step?: string) {
    TestBed.inject(TutorialStore).play({ part, step });
    const steps = PARTS.find((p) => p.id === part)!.steps;
    await shows((steps.find((s) => s.id === step) ?? steps[0]).title);
  }
  /** Changes a bit of everything that the app would keep. */
  function meddle() {
    const slots = store.formation().slots;
    store.move('stapley', null, slots[0].id, 0);
    store.addLineup('Meddled', 'copy');
    store.setTiers(4);
    store.setSeason(2028);
    store.setCoverMode(!store.coverMode());
    store.resetPlan();
    store.savePlayer({ ...SAMPLE_SAVE.players[0], name: 'Changed' });
    store.setRules([]);
    store.saveFormation({
      id: 'custom-meddle',
      name: 'Meddled',
      cells: ['d-0', 'd-1', 'd-3', 'd-4', 'dm-1', 'dm-3', 'am-0', 'am-4', 'st-1', 'st-3'],
    });
    const themes = TestBed.inject(ThemeStore);
    themes.tryOut('markerboard');
    themes.keep();
    const library = TestBed.inject(SaveLibrary);
    library.put({ ...store.save(), name: 'Meddled' });
    library.markBackedUp();
    TestBed.tick();
  }

  beforeEach(() => {
    localStorage.clear();
    forgetRefused();
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
    // jsdom lays nothing out, and the tutorial only points at what has a size.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(100, 100, 200, 50),
    );
    vi.stubGlobal('scrollBy', () => undefined);
  });
  afterEach(() => {
    fixture.destroy();
    closePad();
    forgetRefused();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('the offer', () => {
    const offer = () => el.querySelector('#offer-title')?.textContent;

    it('greets someone who has never been here, and takes them round', async () => {
      await openApp();
      expect(offer()).toBe('Welcome to Groundsman');
      expect(stored()).toBe('[]');

      button('Show me round')!.click();
      await shows('Your squad, planned ahead');
      expect(url()).toBe('/depth-chart');
      expect(store.save().id).toBe(SAMPLE_SAVE.id);
      expect(stored()).toBe('[]');
    });

    it('takes no for an answer', async () => {
      await openApp();
      button('Not now')!.click();
      await fixture.whenStable();
      expect(offer()).toBeUndefined();
      expect(url()).toBe('/import');

      await openApp();
      expect(offer()).toBeUndefined();
    });

    it('leaves people with a save alone', async () => {
      await withSave();
      expect(offer()).toBeUndefined();
      expect(TestBed.inject(TutorialStore).needed()).toBe(false);
    });

    it('leaves people alone who took their only save out', async () => {
      await withSave();
      localStorage.setItem(
        'groundsman.library',
        JSON.stringify({ activeId: null, ids: [], lastBackup: null }),
      );
      await openApp();
      expect(offer()).toBeUndefined();
    });

    it('offers to carry on after a reload halfway', async () => {
      await openApp();
      button('Show me round')!.click();
      await shows('Your squad, planned ahead');
      button('Next')!.click();
      await shows('Where things are');

      await openApp();
      expect(store.hasSave()).toBe(false);
      expect(offer()).toBe('Carry on with the tutorial?');
      button('Carry on')!.click();
      await shows('Where things are');
    });

    it('ends at the import screen for someone who wants their own squad in', async () => {
      await openApp();
      button('Show me round')!.click();
      await shows('Your squad, planned ahead');
      for (const step of PARTS[0].steps.slice(1)) {
        button('Next')!.click();
        await shows(step.title);
      }
      button('Add my own squad')!.click();
      await closed('/import');
      expect(store.hasSave()).toBe(false);
      expect(stored()).toBe('[]');
      expect(progress()).toMatchObject({ answered: true, open: false, done: ['start'] });
    });
  });

  describe('keeps the user’s own things as they were', () => {
    // Plays every step of a part, which a slow machine needs more than the usual 5 seconds for.
    it.each(PARTS.map((p) => p.id))(
      'whichever step of %s it is skipped at',
      { timeout: 15_000 },
      async (id) => {
        await withSave('/squad');
        store.addLineup('Cup team', 'copy');
        store.move('p1', null, store.formation().slots[0].id, 0);
        TestBed.tick();
        const before = stored();
        expect(before).toContain('groundsman.lineups.mine');
        const slots = JSON.stringify(store.plan().slots);
        for (const step of PARTS.find((p) => p.id === id)!.steps) {
          await play(id, step.id);
          expect(store.save().id).toBe(SAMPLE_SAVE.id);
          meddle();
          expect(stored(), step.id).toBe(before);
          document.body.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
          );
          await closed('/squad');
          expect(stored(), step.id).toBe(before);
          expect(store.save().name).toBe('My save');
          expect(store.lineupName()).toBe('Cup team');
          expect(JSON.stringify(store.plan().slots)).toBe(slots);
        }
      },
    );

    it('when the app is reloaded or closed halfway', async () => {
      await withSave();
      const before = stored();
      await play('depth-chart', 'bench');
      meddle();
      await openApp('/depth-chart');
      expect(stored()).toBe(before);
      expect(store.save().id).toBe('mine');
      expect(el.querySelector('.card, dialog[open]')).toBeNull();
      expect(progress()).toMatchObject({ at: { part: 'depth-chart', step: 'bench' } });
    });

    it('with a change made just before it started', async () => {
      await withSave();
      store.setTiers(2);
      await play();
      button('Skip')!.click();
      await closed('/depth-chart');
      expect(store.tiers()).toBe(2);
      expect(stored()).toContain('\\"tiers\\":2');
    });

    it('and what another tab changed meanwhile', async () => {
      await withSave();
      await play();
      const plans = Object.keys(localStorage).find((k) => localStorage[k].includes('"tiers":3'))!;
      localStorage.setItem(plans, localStorage[plans].replaceAll('"tiers":3', '"tiers":5'));
      const other = stored();
      meddle();
      button('Skip')!.click();
      await closed('/depth-chart');
      expect(stored()).toBe(other);
      expect(store.tiers()).toBe(5);
    });

    it('with the season, the cover switch and a theme being tried out', async () => {
      await withSave();
      store.setSeason(2027);
      store.setCoverMode(false);
      const themes = TestBed.inject(ThemeStore);
      const trying = themes.trying();
      await play('depth-chart');
      expect(store.coverMode()).toBe(true);
      meddle();
      button('Skip')!.click();
      await closed('/depth-chart');
      expect(store.season()).toBe(2027);
      expect(store.coverMode()).toBe(false);
      expect(themes.trying()).toBe(trying);
    });

    it('when the squad isn’t one of their saves', async () => {
      await openApp('/depth-chart', FICTIONAL_SAVE);
      expect(el.querySelector('#offer-title')).toBeNull();
      const before = stored();
      await play();
      button('Skip')!.click();
      await closed('/depth-chart');
      expect(store.save().id).toBe(FICTIONAL_SAVE.id);
      expect(stored()).toBe(before);
    });

    it('when the browser stores nothing', async () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('blocked', 'SecurityError');
      });
      await openApp();
      button('Not now')!.click();
      store.applyImport(mine, [], true);
      await fixture.whenStable();
      await play('start', 'saving').catch(() => undefined);
      expect(title()).toBe('Changes aren’t being kept');
      button('Skip')!.click();
      await closed('/import');
      expect(store.save().name).toBe('My save');
    });
  });

  describe('on the screens that hold the user’s own things', () => {
    const page = () => el.querySelector<HTMLElement>('.page')!;

    it('switches the saves screen off, with a second save to look at', async () => {
      await withSave('/saves');
      const before = stored();
      for (const step of PARTS.find((p) => p.id === 'saves')!.steps) {
        await play('saves', step.id);
        await vi.waitFor(() => expect(page().inert, step.id).toBe(true));
        expect(el.querySelectorAll('.save-row')).toHaveLength(2);
        expect(el.textContent).not.toContain('My save');
      }
      button('Finish')!.click();
      await closed('/saves');
      expect(page().inert).toBeFalsy();
      expect(el.querySelectorAll('.save-row')).toHaveLength(1);
      expect(el.querySelector('.save-row')!.textContent).toContain('My save');
      expect(stored()).toBe(before);
    });

    it('puts a theme being tried out back, whatever was kept in the tutorial', async () => {
      await withSave('/settings');
      const themes = TestBed.inject(ThemeStore);
      themes.tryOut('blackboard', { magnets: 'each' });
      await fixture.whenStable();
      const [before, trying] = [stored(), themes.trying()];
      expect(trying).not.toBeNull();

      await play('settings');
      expect(themes.trying()).toBeNull();
      themes.tryOut('markerboard');
      await vi.waitFor(() => expect(el.querySelector('.card .done')).not.toBeNull());
      themes.keep();
      TestBed.tick();
      expect(themes.picked()).toBe('markerboard');
      expect(stored()).toBe(before);

      button('Skip')!.click();
      await closed('/settings');
      expect(themes.picked()).not.toBe('markerboard');
      expect(themes.trying()).toEqual(trying);
      expect(stored()).toBe(before);
    });

    it('hides players who have left as the user does, and puts that back', async () => {
      await withSave('/season-timeline');
      const themes = TestBed.inject(ThemeStore);
      themes.setLeavers('hidden');
      const before = stored();
      await play('season-timeline');
      expect(themes.leavers()).toBe('hidden');
      expect(el.querySelector('.tl-out')).toBeNull();
      themes.setLeavers('grey');
      await fixture.whenStable();
      expect(el.querySelector('.tl-out')).not.toBeNull();
      button('Skip')!.click();
      await closed('/season-timeline');
      expect(themes.leavers()).toBe('hidden');
      expect(stored()).toBe(before);
    });

    it('takes nothing typed on a screen into the tutorial, or out of it', async () => {
      await withSave('/squad');
      const search = () => el.querySelector<HTMLInputElement>('.squad-tools input')!;
      const type = async (text: string) => {
        search().value = text;
        search().dispatchEvent(new Event('input', { bubbles: true }));
        await fixture.whenStable();
      };
      await type('zzz');
      await play('squad', 'find');
      expect(search().value).toBe('');
      await type('kli');
      await vi.waitFor(() => expect(el.querySelector('.card .done')).not.toBeNull());
      button('Next')!.click();
      await shows('Sort the list');
      expect(search().value).toBe('');
      await type('kli');
      button('Skip')!.click();
      await closed('/squad');
      expect(search().value).toBe('');
    });
  });

  describe('and What’s new', () => {
    const NEWER = '99.0.0';
    /** Opens the app as main does, with a newer version than was seen here. */
    async function openNewer(url = '/depth-chart') {
      fixture?.destroy();
      TestBed.resetTestingModule();
      closePad();
      TestBed.configureTestingModule({
        imports: [App],
        providers: [
          provideRouter(routes),
          { provide: APP_VERSION, useValue: NEWER },
          { provide: SAVE, useFactory: () => inject(SaveLibrary).active() },
        ],
      });
      TestBed.inject(WhatsNewStore).start();
      store = TestBed.inject(PlanStore);
      fixture = TestBed.createComponent(App);
      el = fixture.nativeElement;
      document.body.append(el);
      TestBed.inject(Router).setUpLocationChangeListener();
      await TestBed.inject(Router).navigateByUrl(url);
      await fixture.whenStable();
    }
    const news = () => el.querySelector<HTMLDialogElement>('dialog.news');
    const offer = () => el.querySelector('#offer-title');
    const seen = () => localStorage.getItem(SEEN_VERSION_KEY);

    it('someone new gets the tutorial only, and has nothing to catch up on', async () => {
      await openNewer('/');
      expect(offer()).not.toBeNull();
      expect(news()).toBeNull();
      expect(seen()).toBe(NEWER);
    });

    it('someone without a save who saw an older version gets one, then the other', async () => {
      localStorage.setItem(SEEN_VERSION_KEY, '0.8.0');
      await openNewer('/');
      expect(offer()).not.toBeNull();
      expect(news()).toBeNull();
      button('Show me round')!.click();
      await shows('Your squad, planned ahead');
      button('Skip')!.click();
      await vi.waitFor(() => expect(padOpen()).toBe(false));
      expect(news()).toBeNull();
      expect(seen()).toBe('0.8.0');

      await openNewer('/');
      expect(offer()).toBeNull();
      await vi.waitFor(() => expect(news()?.open).toBe(true));
    });

    it('carrying on after a reload leaves the version unseen', async () => {
      localStorage.setItem(SEEN_VERSION_KEY, '0.8.0');
      localStorage.setItem(
        TUTORIAL_KEY,
        JSON.stringify({ answered: true, open: true, at: { part: 'start', step: 'screens' } }),
      );
      await openNewer('/');
      expect(offer()?.textContent).toContain('Carry on');
      expect(news()).toBeNull();
      button('Carry on')!.click();
      await vi.waitFor(() => expect(el.querySelector('.card')).not.toBeNull());
      expect(news()).toBeNull();
      expect(seen()).toBe('0.8.0');
    });

    it('someone with a save cut off halfway gets What’s new, not the tutorial', async () => {
      await withSave();
      localStorage.setItem(SEEN_VERSION_KEY, '0.8.0');
      await play('squad');
      await openNewer();
      await vi.waitFor(() => expect(news()?.open).toBe(true));
      expect(offer()).toBeNull();
      expect(el.querySelector('.card')).toBeNull();
      expect(seen()).toBe('0.8.0');
      TestBed.inject(WhatsNewStore).close();
      expect(seen()).toBe(NEWER);
    });

    it('What’s new stays away, unseen, if the tutorial was quicker', async () => {
      await withSave();
      localStorage.setItem(SEEN_VERSION_KEY, '0.8.0');
      fixture.destroy();
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [provideRouter(routes), { provide: APP_VERSION, useValue: NEWER }],
      });
      const whatsNew = TestBed.inject(WhatsNewStore);
      whatsNew.start();
      expect(whatsNew.due()).toBe(true);
      TestBed.inject(TutorialStore).play({ part: 'start' });
      whatsNew.show();
      expect(whatsNew.open()).toBe(false);
      expect(whatsNew.due()).toBe(false);
      whatsNew.close();
      expect(seen()).toBe('0.8.0');
    });
  });

  it('goes back to where it was started with the browser’s Back', async () => {
    await withSave('/guide');
    await play();
    expect(url()).toBe('/depth-chart');
    TestBed.inject(Location).back();
    await closed('/guide');
    expect(store.save().id).toBe('mine');
  });

  it('waits while the user looks at another screen', async () => {
    await withSave();
    await play();
    await TestBed.inject(Router).navigateByUrl('/squad');
    await vi.waitFor(() => expect(button('Back to the tutorial')).toBeDefined());
    expect(store.save().id).toBe(SAMPLE_SAVE.id);
    button('Back to the tutorial')!.click();
    await shows('Your squad, planned ahead');
    expect(url()).toBe('/depth-chart');
  });

  it.each(['/import', '/saves', '/settings'])('closes for %s, on their own save', async (path) => {
    await withSave();
    await play();
    await TestBed.inject(Router).navigateByUrl(path);
    await closed(path);
    expect(store.save().id).toBe('mine');
  });

  it('notices a task being done, and Next works without doing it', async () => {
    await withSave();
    await play('depth-chart', 'add');
    expect(document.activeElement?.textContent).toContain('Show me where');
    store.move('amankrah', null, 'dl', 1);
    await vi.waitFor(() =>
      expect(el.querySelector('.card .done')?.textContent).toContain('That’s D (L) covered.'),
    );
    button('Next')!.click();
    await shows('Take a player off');
    button('Next')!.click();
    await shows('Drag to another position');
  });

  it('starts the sample over when a step needs it as it was', async () => {
    await withSave();
    await play('depth-chart', 'numbers');
    store.move('amankrah', null, 'dl', 1);
    button('Next')!.click();
    await shows('Add a player');
    expect(store.plan().slots['dl']).toEqual(['overbeck']);
  });

  it('is in the Guide, with each part to play again or carry on with', async () => {
    await withSave('/guide');
    const names = () =>
      [...el.querySelectorAll('app-tutorial-list button')].map((b) => b.textContent!.trim());
    expect([...el.querySelectorAll('app-tutorial-list h3')].map((h) => h.textContent)).toEqual(
      PARTS.map((p) => p.title),
    );
    expect(names()).toEqual(PARTS.map(() => 'Play'));

    el.querySelector<HTMLButtonElement>('#play-start')!.click();
    await shows('Your squad, planned ahead');
    button('Next')!.click();
    await shows('Where things are');
    button('Skip')!.click();
    await closed('/guide');
    expect(names()).toEqual(['Carry on', 'Start over', ...PARTS.slice(1).map(() => 'Play')]);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('play-start'));
  });

  it('is in the Help panel, with the part about that screen', async () => {
    await withSave();
    const fromHelp = async () => {
      el.querySelector<HTMLButtonElement>('.topbar .help-btn')!.click();
      let play!: HTMLButtonElement;
      await vi.waitFor(() => {
        play = el.querySelector<HTMLButtonElement>('dialog.help footer button')!;
        expect(play).not.toBeNull();
      });
      return play;
    };
    const play = await fromHelp();
    expect(play.textContent).toContain('Tutorial for this screen');
    play.click();
    await shows('One position');
    button('Skip')!.click();
    await closed('/depth-chart');
    await TestBed.inject(Router).navigateByUrl('/import');
    await fixture.whenStable();
    expect((await fromHelp()).textContent).toContain('Play the tutorial');
  });
});
