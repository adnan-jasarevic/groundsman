import { DOCUMENT } from '@angular/core';
import {
  ComponentFixture,
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { MissingScreen } from '../chunk-recovery';
import { DepthChart } from '../depth-chart/depth-chart';
import { HelpStore } from '../help/help-store';
import { forgetRefused } from '../state/browser-storage';
import { PlanStore, SAVE } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { ReloadNotice } from './reload-notice';

describe('Reload notice', () => {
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
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: SAVE, useValue: FICTIONAL_SAVE }],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
  });

  afterEach(() => vi.restoreAllMocks());

  const notice = (f: ComponentFixture<unknown>) =>
    (f.nativeElement as HTMLElement).querySelector<HTMLDialogElement>('dialog.confirm');
  const button = (f: ComponentFixture<unknown>, text: string) =>
    [...notice(f)!.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!;

  async function dismiss(f: ComponentFixture<unknown>) {
    button(f, 'Not now').click();
    await new Promise((done) => setTimeout(done));
    await f.whenStable();
  }

  it('shows in place of a sheet that could not load, each time it is asked for', async () => {
    const store = TestBed.inject(PlanStore);
    const help = TestBed.inject(HelpStore);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    for (const block of await fixture.getDeferBlocks()) await block.render(DeferBlockState.Error);
    expect(notice(fixture)).toBeNull();

    for (let i = 0; i < 2; i++) {
      store.editing.set('new');
      await fixture.whenStable();
      expect(notice(fixture)!.open).toBe(true);
      expect(notice(fixture)!.textContent).toContain('Reload for the new version');
      await dismiss(fixture);
      expect(notice(fixture)).toBeNull();
      expect(store.editing()).toBeNull();
    }

    help.open('squad');
    await fixture.whenStable();
    expect(notice(fixture)!.open).toBe(true);
    await dismiss(fixture);
    expect(help.topic()).toBeNull();
  });

  it('shows in place of the formation sheet', async () => {
    const store = TestBed.inject(PlanStore);
    const fixture = TestBed.createComponent(DepthChart);
    await fixture.whenStable();
    for (const block of await fixture.getDeferBlocks()) await block.render(DeferBlockState.Error);
    store.editingFormation.set('new');
    await fixture.whenStable();
    expect(notice(fixture)!.open).toBe(true);
    await dismiss(fixture);
    expect(store.editingFormation()).toBeNull();
  });

  it('shows when a screen could not load', async () => {
    const missing = TestBed.inject(MissingScreen);
    const fixture = TestBed.createComponent(App);
    missing.url.set('/squad');
    await fixture.whenStable();
    expect(notice(fixture)!.open).toBe(true);
    await dismiss(fixture);
    expect(missing.url()).toBeNull();
  });

  it('reloads the page, or opens the screen that was asked for', async () => {
    const location = { reload: vi.fn(), assign: vi.fn() };
    const doc = new Proxy(document, {
      get: (target, key) => {
        if (key === 'location') return location;
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const component = TestBed.overrideComponent(ReloadNotice, {
      add: { providers: [{ provide: DOCUMENT, useValue: doc }] },
    }).createComponent(ReloadNotice);
    await component.whenStable();
    button(component, 'Reload').click();
    expect(location.reload).toHaveBeenCalledTimes(1);
    component.componentRef.setInput('url', '/squad');
    await component.whenStable();
    button(component, 'Reload').click();
    expect(location.assign.mock.calls).toEqual([['/squad']]);
  });

  it('waits for a connection', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const fixture = TestBed.createComponent(ReloadNotice);
    await fixture.whenStable();
    expect(notice(fixture)!.open).toBe(true);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain("You're offline");
    expect(el.querySelector<HTMLButtonElement>('.primary')!.disabled).toBe(true);
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await fixture.whenStable();
    expect(el.textContent).toContain('Reload for the new version');
    expect(el.querySelector<HTMLButtonElement>('.primary')!.disabled).toBe(false);
  });

  it('offers a backup with the latest changes when the browser is not storing them', async () => {
    const store = TestBed.inject(PlanStore);
    let file: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      file = blob as Blob;
      return 'blob:x';
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(ReloadNotice);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.confirm-backup')).toBeNull();

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    store.savePlayer({ ...FICTIONAL_SAVE.players[0], id: 'm-1', name: 'Marek Sild' });
    await fixture.whenStable();
    expect(TestBed.inject(SaveLibrary).problem()).toBe('unavailable');
    expect(el.textContent).not.toContain('Your saves stay in this browser');
    el.querySelector<HTMLButtonElement>('.confirm-backup button')!.click();
    await fixture.whenStable();
    expect(el.querySelector('.confirm-backup')!.textContent).toContain('Backup file saved');
    expect(await file!.text()).toContain('Marek Sild');
  });

  it('backs up every save when there are several that exist only in this tab', async () => {
    const store = TestBed.inject(PlanStore);
    let file: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      file = blob as Blob;
      return 'blob:x';
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    for (const id of ['a', 'b'])
      store.startByHand({ ...FICTIONAL_SAVE, id, name: `Save ${id}`, sample: undefined });
    const fixture = TestBed.createComponent(ReloadNotice);
    await fixture.whenStable();
    button(fixture, 'Back up all saves').click();
    const { saves } = JSON.parse(await file!.text());
    expect(saves.map((s: { save: { name: string } }) => s.save.name)).toEqual(['Save a', 'Save b']);
  });
});
