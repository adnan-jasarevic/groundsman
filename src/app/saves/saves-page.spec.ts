import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FakeAccount } from '../../testing/fake-account';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { FICTIONAL_HEADERS, FICTIONAL_ROWS, toFmText } from '../../testing/fm-exports';
import { App } from '../app';
import { routes } from '../app.routes';
import { SaveFile } from '../domain/models';
import { makeBackup } from '../state/backup';
import { forgetRefused } from '../state/browser-storage';
import { PlanStore, SAVE } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { Sync } from '../sync/sync';
import { COMING_SOON } from '../ui/coming-soon';

const mine: SaveFile = { ...FICTIONAL_SAVE, sample: undefined };
const other: SaveFile = { ...mine, id: 'other', name: 'Harrowgate 2nd go' };

describe('Saves & backup', () => {
  let router: Router;
  let store: PlanStore;
  let library: SaveLibrary;

  async function open(url: string) {
    const fixture = TestBed.createComponent(App);
    await router.navigateByUrl(url);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  beforeEach(() => {
    localStorage.clear();
    forgetRefused();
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
    store = TestBed.inject(PlanStore);
    library = TestBed.inject(SaveLibrary);
    store.applyImport(mine, [], true);
    store.applyImport(other, [], true);
  });

  afterEach(() => vi.restoreAllMocks());

  it('lists the saves and only deletes one once its name is typed', async () => {
    const { fixture, el } = await open('/saves');
    const rows = el.querySelectorAll('.save-row');
    expect(rows.length).toBe(2);
    expect(rows[1].textContent).toContain('Harrowgate 2nd go');
    expect(rows[1].textContent).toContain('Open');

    (rows[1].querySelector('[data-action=delete]') as HTMLButtonElement).click();
    await fixture.whenStable();
    const dialog = el.querySelector('dialog[open]')!;
    expect(dialog.textContent).toContain('Delete Harrowgate 2nd go?');
    const confirm = dialog.querySelector('.btn.danger') as HTMLButtonElement;
    const box = dialog.querySelector('input') as HTMLInputElement;

    type(box, 'harrowgate 2nd go');
    await fixture.whenStable();
    expect(confirm.disabled).toBe(true);

    type(box, 'Harrowgate 2nd go');
    await fixture.whenStable();
    expect(confirm.disabled).toBe(false);
    confirm.click();
    await fixture.whenStable();

    expect(library.saves().map((s) => s.name)).toEqual(['Harrowgate Town']);
    expect(store.save().id).toBe(mine.id);
    expect(el.querySelector('.saves-notice')?.textContent).toContain('Deleted Harrowgate 2nd go');
  });

  it('deletes a save whose name has more spaces than the screen shows', async () => {
    store.rename(other.id, 'Harrowgate  2nd\u00a0go');
    const { fixture, el } = await open('/saves');
    el.querySelectorAll<HTMLButtonElement>('[data-action=delete]')[1].click();
    await fixture.whenStable();
    type(el.querySelector<HTMLInputElement>('dialog input')!, 'Harrowgate 2nd go');
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>('dialog .btn.danger')!.click();
    expect(library.saves().map((s) => s.name)).toEqual(['Harrowgate Town']);
  });

  describe('with an account', () => {
    let account: FakeAccount;

    beforeEach(() => {
      account = new FakeAccount();
      vi.stubGlobal('fetch', account.fetch);
    });
    afterEach(() => vi.unstubAllGlobals());

    async function openSynced() {
      const { fixture, el } = await open('/saves?signin=done');
      await vi.waitFor(() => expect(el.textContent).toContain('Up to date'));
      return { fixture, el };
    }

    it('offers to sign in, unless the site has no accounts', async () => {
      account.user = null;
      const { el } = await open('/saves');
      expect(el.querySelector('.google-btn')?.getAttribute('href')).toBe('/api/auth/google');
      expect(account.calls).toEqual(['GET me']);
    });

    it('shows no trace of accounts on a site without them', async () => {
      account.available = false;
      account.user = null;
      const { fixture, el } = await open('/saves');
      await vi.waitFor(() => expect(el.querySelector('.sync-panel')).toBeNull());
      await fixture.whenStable();
      expect(el.querySelector('.google-btn')).toBeNull();
    });

    it('suggests signing in to an empty browser only when that can help', async () => {
      library.saves().forEach((s) => store.deleteSave(s.id));
      account.user = null;
      const { fixture, el } = await open('/saves');
      const empty = () => el.querySelector('.saves-empty')!.textContent;
      expect(empty()).toContain('or sign in');
      account.user = { id: 'u1', email: 'ann@example.com' };
      await TestBed.inject(Sync).check();
      await fixture.whenStable();
      expect(empty()).toContain('or restore a backup file.');
      expect(empty()).not.toContain('sign in');
    });

    it('says where the saves are: here only, in the account too, or left there', async () => {
      account.user = null;
      const { fixture, el } = await open('/saves');
      const note = () => el.querySelector('.storage-note')!.textContent;
      expect(note()).toContain('in this browser and nowhere else. Clearing');
      account.user = { id: 'u1', email: 'ann@example.com' };
      const sync = TestBed.inject(Sync);
      await sync.check();
      await fixture.whenStable();
      expect(note()).toContain('and are in your account too. Clearing');
      await sync.signOut();
      await fixture.whenStable();
      expect(note()).toContain(
        "While you're signed out, changes don't reach your account. Clearing",
      );
      expect(note()).not.toContain('nowhere else');
    });

    it('says when signing in failed, once', async () => {
      account.user = null;
      const { el } = await open('/saves?signin=failed');
      expect(el.querySelector('.sync-panel [role=alert]')?.textContent).toContain('didn’t work');
      expect(router.url).toBe('/saves');
    });

    it('takes a save off this device without asking for its name, and gets it back', async () => {
      const { fixture, el } = await openSynced();
      expect(account.names()).toEqual(['Harrowgate 2nd go', 'Harrowgate Town']);
      el.querySelectorAll<HTMLButtonElement>('[data-action=delete]')[1].click();
      await fixture.whenStable();
      el.querySelector<HTMLButtonElement>('dialog[open] [type=submit]')!.click();
      await vi.waitFor(() => expect(el.querySelector('.sync-away')).not.toBeNull());
      expect(library.saves().map((s) => s.name)).toEqual(['Harrowgate Town']);
      expect(account.names()).toEqual(['Harrowgate 2nd go', 'Harrowgate Town']);
      el.querySelector<HTMLButtonElement>('.sync-away button')!.click();
      await vi.waitFor(() => expect(library.saves()).toHaveLength(2));
    });

    it('deletes a save everywhere only once its name is typed', async () => {
      const { fixture, el } = await openSynced();
      el.querySelectorAll<HTMLButtonElement>('[data-action=delete]')[1].click();
      await fixture.whenStable();
      const dialog = el.querySelector('dialog[open]')!;
      dialog
        .querySelector<HTMLInputElement>('input[value=everywhere]')!
        .dispatchEvent(new Event('change'));
      await fixture.whenStable();
      const confirm = dialog.querySelector<HTMLButtonElement>('.btn.danger')!;
      expect(confirm.disabled).toBe(true);
      type(dialog.querySelector('input[type=text]')!, 'Harrowgate 2nd go');
      await fixture.whenStable();
      confirm.click();
      await vi.waitFor(() => expect(account.names()).toEqual(['Harrowgate Town']));
      expect(library.saves()).toHaveLength(1);
    });

    it('deletes the account and leaves the saves', async () => {
      const { fixture, el } = await openSynced();
      el.querySelector<HTMLButtonElement>('.sync-links .danger')!.click();
      await fixture.whenStable();
      el.querySelector<HTMLButtonElement>('dialog[open] .btn.danger')!.click();
      await vi.waitFor(() => expect(el.querySelector('.google-btn')).not.toBeNull());
      expect(account.rows.size).toBe(0);
      expect(library.saves()).toHaveLength(2);
    });
  });

  it('backs up the open save with changes the browser would not store', async () => {
    const { el } = await open('/saves');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    store.savePlayer({ ...FICTIONAL_SAVE.players[0], id: 'm-1', name: 'Marek Sild' });
    let file: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      file = blob as Blob;
      return 'blob:x';
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const all = [...el.querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Back up everything'),
    )!;
    all.click();
    expect(await file!.text()).toContain('Marek Sild');
  });

  it('says when one save was backed up, which is everything when it is the only one', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x' }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { fixture, el } = await open('/saves');
    const backUp = async () => {
      [...el.querySelectorAll<HTMLButtonElement>('.save-row button')]
        .find((b) => b.textContent!.trim().startsWith('Back up'))!
        .click();
      await fixture.whenStable();
    };
    await backUp();
    expect(el.querySelector('.saves-notice')?.textContent).toContain('for Harrowgate Town');
    expect(library.lastBackup()).toBeNull();
    store.deleteSave(other.id);
    await fixture.whenStable();
    await backUp();
    expect(library.lastBackup()).not.toBeNull();
    vi.unstubAllGlobals();
  });

  it('restores a backup next to the saves already here', async () => {
    const { fixture, el } = await open('/saves');
    const file = new File(
      [JSON.stringify(makeBackup([{ save: mine, plans: null }]))],
      'backup.json',
    );
    const input = el.querySelector('.side-panel input[type=file]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    expect(library.saves().map((s) => s.name)).toEqual([
      'Harrowgate Town',
      'Harrowgate 2nd go',
      'Harrowgate Town (restored)',
    ]);
    expect(el.querySelector('.saves-notice')?.textContent).toContain('Restored 1 save');
  });

  it('imports into a new save from Add save and leaves the open one alone', async () => {
    const { fixture, el } = await open('/import?as=new');
    expect(el.querySelector('.import-target .on')?.textContent).toContain('New save');

    (el.querySelector('.paste .text-btn') as HTMLButtonElement).click();
    await fixture.whenStable();
    type(el.querySelector('textarea')!, toFmText(FICTIONAL_HEADERS, FICTIONAL_ROWS));
    await fixture.whenStable();
    (el.querySelector('.paste .btn') as HTMLButtonElement).click();
    await fixture.whenStable();

    // A new save starts from nothing, so everyone is arriving.
    expect(el.querySelector('.board-col h2')?.textContent).toContain('Players');
    const [club, name] = Array.from(
      el.querySelectorAll<HTMLInputElement>('.import-band input[type=text]'),
    );
    type(club, 'Harju Athletic');
    await fixture.whenStable();
    expect(name.value).toBe('Harju Athletic');
    type(name, 'Harju long game');
    await fixture.whenStable();
    (el.querySelector('.import-foot .btn.primary') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(router.url).toBe('/depth-chart');
    expect(store.save().name).toBe('Harju long game');
    expect(library.saves().map((s) => [s.name, s.players])).toEqual([
      ['Harrowgate Town', mine.players.length],
      ['Harrowgate 2nd go', mine.players.length],
      ['Harju long game', 8],
    ]);
  });

  it('lists the planned features, if any, for phones, with nothing to press', async () => {
    const { el } = await open('/saves');
    expect(el.querySelector('.soon-panel h2')?.textContent).toBe(
      COMING_SOON.length ? 'Coming soon' : undefined,
    );
    expect([...el.querySelectorAll('.soon-panel li strong')].map((n) => n.textContent)).toEqual(
      COMING_SOON.map((f) => f.name),
    );
    expect(el.querySelectorAll('.soon-panel :is(a, button)').length).toBe(0);
  });
});
