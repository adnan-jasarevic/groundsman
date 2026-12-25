import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { version } from '../../../package.json';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { writeLibrary, writeSave } from '../state/save-storage';
import { RELEASES } from './changelog';
import { APP_VERSION, SEEN_VERSION_KEY, WhatsNewStore } from './whats-new-store';

const seen = () => localStorage.getItem(SEEN_VERSION_KEY);

/** A browser that has been used before: one save in the library. */
function keepSave() {
  writeSave(FICTIONAL_SAVE);
  writeLibrary({ activeId: FICTIONAL_SAVE.id, ids: [FICTIONAL_SAVE.id], lastBackup: null });
}

describe("What's new", () => {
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
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] });
  });

  afterEach(() => vi.restoreAllMocks());

  describe('when it is due', () => {
    function start(running = '0.13.0') {
      TestBed.overrideProvider(APP_VERSION, { useValue: running });
      const store = TestBed.inject(WhatsNewStore);
      store.start();
      return store;
    }

    it('stays away from someone new and notes the version', () => {
      expect(start().due()).toBe(false);
      expect(seen()).toBe('0.13.0');
    });

    it('greets someone with a save from before versions were kept', () => {
      keepSave();
      const store = start();
      expect(store.due()).toBe(true);
      expect(store.since()).toBeNull();
      expect(seen()).toBeNull();
    });

    it.each([
      ['0.12.0', true],
      ['0.9.9', true],
      ['0.13.0', false],
      ['0.14.0', false],
    ])('last seen %s: %s', (stored, due) => {
      keepSave();
      localStorage.setItem(SEEN_VERSION_KEY, stored);
      const store = start();
      expect(store.due()).toBe(due);
      expect(store.since()).toBe(due ? stored : null);
      expect(seen()).toBe(stored);
    });

    it.each(['', 'junk', '{"v":1}', '0.12'])('treats %j as nothing stored', (junk) => {
      localStorage.setItem(SEEN_VERSION_KEY, junk);
      expect(start().due()).toBe(false);
      expect(seen()).toBe('0.13.0');

      TestBed.resetTestingModule();
      localStorage.setItem(SEEN_VERSION_KEY, junk);
      keepSave();
      const store = start();
      expect(store.due()).toBe(true);
      expect(store.since()).toBeNull();
    });

    it('stays away when the browser stores nothing', () => {
      keepSave();
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      expect(start().due()).toBe(false);

      TestBed.resetTestingModule();
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      expect(start().due()).toBe(false);
    });
  });

  describe('the window', () => {
    async function openApp(url = '/squad') {
      const store = TestBed.inject(WhatsNewStore);
      if (!store.due()) store.start();
      const fixture = TestBed.createComponent(App);
      await TestBed.inject(Router).navigateByUrl(url);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const dialog = () => el.querySelector<HTMLDialogElement>('dialog.news');
      return { fixture, el, dialog, store };
    }

    it('lists every version since the last one seen, newest first', async () => {
      keepSave();
      localStorage.setItem(SEEN_VERSION_KEY, '0.8.0');
      const { dialog, store } = await openApp();
      expect(dialog()!.open).toBe(true);
      expect(store.open()).toBe(true);
      expect(document.activeElement?.id).toBe('news-title');
      const expected = RELEASES.slice(
        0,
        RELEASES.findIndex((r) => r.version === '0.8.0'),
      );
      const headings = [...dialog()!.querySelectorAll('h3')].map((h) => h.textContent);
      expect(headings.length).toBe(expected.length);
      expected.forEach((r, i) => expect(headings[i]).toContain(`Version ${r.version}`));
      expect(dialog()!.querySelectorAll('li').length).toBe(
        expected.reduce((n, r) => n + r.changes.length, 0),
      );
    });

    it('is not loaded when there is nothing to show', async () => {
      const { dialog, store } = await openApp('/import');
      expect(dialog()).toBeNull();
      expect(store.open()).toBe(false);
    });

    it.each([
      ['its button', (d: HTMLDialogElement) => d.querySelector<HTMLElement>('button')!.click()],
      ['Escape', (d: HTMLDialogElement) => d.close()],
      [
        'a press beside it',
        (d: HTMLDialogElement) => {
          d.dispatchEvent(new Event('pointerdown', { bubbles: true }));
          d.click();
        },
      ],
      ['the version history', (d: HTMLDialogElement) => d.querySelector('a')!.click()],
    ])('closes with %s and does not come back', async (_, close) => {
      keepSave();
      const { fixture, dialog, store } = await openApp();
      close(dialog()!);
      // A dialog tells of its closing a moment later.
      await vi.waitFor(() => expect(store.open()).toBe(false));
      await fixture.whenStable();
      expect(dialog()!.open).toBe(false);
      expect([store.open(), store.due()]).toEqual([false, false]);
      expect(seen()).toBe(version);

      TestBed.resetTestingModule();
      const next = TestBed.inject(WhatsNewStore);
      next.start();
      expect(next.due()).toBe(false);
    });

    it('stays open when a press starts inside and ends beside it', async () => {
      keepSave();
      const { fixture, dialog } = await openApp();
      dialog()!
        .querySelector('li')!
        .dispatchEvent(new Event('pointerdown', { bubbles: true }));
      dialog()!.click();
      await fixture.whenStable();
      expect(dialog()!.open).toBe(true);
    });

    it.each([
      ['another dialog is open', () => document.body.append(openDialog())],
      ['someone has started', () => document.dispatchEvent(new Event('pointerdown'))],
    ])('waits for the next visit when %s', async (_, interrupt) => {
      keepSave();
      const store = TestBed.inject(WhatsNewStore);
      store.start();
      interrupt();
      const { dialog } = await openApp();
      document.querySelector('.in-the-way')?.remove();
      expect(dialog()?.open ?? false).toBe(false);
      expect([store.open(), store.due()]).toEqual([false, false]);
      expect(seen()).toBeNull();
    });

    it('shows every version in the version history, linked from the guide', async () => {
      const { fixture, el } = await openApp('/guide');
      const link = el.querySelector<HTMLAnchorElement>('.guide-note a')!;
      expect(link.getAttribute('href')).toBe('/guide/versions');

      await TestBed.inject(Router).navigateByUrl('/guide/versions');
      await fixture.whenStable();
      const versions = [...el.querySelectorAll('.versions h2')].map((h) => h.textContent);
      expect(versions).toEqual(RELEASES.map((r) => r.version));
      expect(el.querySelector('.rail a[href="/guide"]')?.classList).toContain('on');
    });
  });
});

function openDialog(): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'in-the-way';
  dialog.open = true;
  return dialog;
}
