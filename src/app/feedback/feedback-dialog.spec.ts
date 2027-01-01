import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { PlanStore, SAVE } from '../state/plan-store';
import { APP_VERSION } from '../whats-new/whats-new-store';

describe('Send feedback', () => {
  let fixture: ComponentFixture<App>;
  let el: HTMLElement;
  const writeText = vi.fn<(text: string) => Promise<void>>();

  const button = (name: string, within: ParentNode = el) =>
    [...within.querySelectorAll<HTMLElement>('button, a')].find(
      (b) => b.textContent?.trim() === name,
    )!;
  const dialog = () => el.querySelector<HTMLDialogElement>('dialog.feedback')!;
  const box = () => dialog().querySelector<HTMLTextAreaElement>('#feedback-text')!;
  const link = () => button('Open on GitHub', dialog()) as HTMLAnchorElement;
  const body = () => new URL(link().href).searchParams.get('body')!;

  async function press(target: HTMLElement) {
    target.click();
    await fixture.whenStable();
  }
  async function write(text: string) {
    box().value = text;
    box().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }
  async function open(from = button('Send feedback', el.querySelector('.rail')!)) {
    await press(from);
    await vi.waitFor(() => expect(dialog()?.open).toBe(true));
    await fixture.whenStable();
  }
  const close = () => press(dialog().querySelector<HTMLElement>('header button')!);

  async function start(url: string) {
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement;
    // Only what is in the page can take the focus.
    document.body.append(el);
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
    writeText.mockReset().mockResolvedValue();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        { provide: SAVE, useValue: null },
        { provide: APP_VERSION, useValue: '1.2.3' },
      ],
    });
    TestBed.inject(PlanStore).applyImport({ ...FICTIONAL_SAVE, sample: undefined }, [], true);
  });

  afterEach(() => {
    el.remove();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('copies the same message that GitHub gets, with the details that are shown', async () => {
    await start('/squad');
    await open();
    await write('The list jumps.');
    await press(button('Copy text', dialog()));

    const shown = [...dialog().querySelectorAll('dl div')].map((d) =>
      [...d.children].map((c) => c.textContent).join(': '),
    );
    expect(shown.map((line) => line.split(':')[0])).toEqual([
      'Version',
      'Screen',
      'Browser',
      'Window',
      'Theme',
    ]);
    expect(shown.slice(0, 2)).toEqual(['Version: 1.2.3', 'Screen: Squad']);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      `Something's wrong\n\nThe list jumps.\n\n${shown.join('\n')}`,
    );
    expect(body()).toBe(writeText.mock.calls[0][0]);
    expect(dialog().querySelector('[role=status]')?.textContent).toContain('Copied');
  });

  it.each(['/depth-chart', '/squad', '/season-timeline', '/shortlist', '/import', '/saves'])(
    'takes nothing from the save on %s',
    async (url) => {
      await start(url);
      await open();
      const message = decodeURIComponent(link().href);
      const { name, club, shortCode, players } = FICTIONAL_SAVE;
      for (const word of [name, club, shortCode, ...players.map((p) => p.name)])
        expect(message).not.toContain(word);
      // Nothing but the five details and the kind.
      expect(body().split('\n').filter(Boolean).length).toBe(6);
    },
  );

  it('leaves the details out when they are unticked', async () => {
    await start('/squad');
    await open();
    await write('Print the squad');
    await press(dialog().querySelector<HTMLElement>('input[value=idea]')!);
    expect(dialog().querySelector('label[for=feedback-text]')?.textContent).toContain('idea');
    const tick = dialog().querySelector<HTMLInputElement>('input[type=checkbox]')!;
    expect(tick.checked).toBe(true);
    await press(tick);
    expect(dialog().querySelector('dl')).toBeNull();
    expect(body()).toBe('An idea\n\nPrint the squad');
  });

  it('asks for some text first', async () => {
    await start('/squad');
    await open();
    for (const name of ['Copy text', 'Open on GitHub']) {
      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      button(name, dialog()).dispatchEvent(click);
      await fixture.whenStable();
      expect(document.activeElement).toBe(box());
      expect(box().getAttribute('aria-invalid')).toBe('true');
      if (name === 'Open on GitHub') expect(click.defaultPrevented).toBe(true);
    }
    expect(writeText).not.toHaveBeenCalled();
  });

  it.each([
    ['refuses', () => writeText.mockRejectedValue(new Error('not allowed'))],
    ['is missing', () => Reflect.deleteProperty(navigator, 'clipboard')],
  ])('shows the message selected when the clipboard %s, and keeps the text', async (_, refuse) => {
    refuse();
    await start('/squad');
    await open();
    await write('The list jumps.');
    await press(button('Copy text', dialog()));
    await vi.waitFor(() => expect(dialog().querySelector('.fb-copy')).not.toBeNull());

    const copy = dialog().querySelector<HTMLTextAreaElement>('.fb-copy')!;
    expect(copy.value).toBe(body());
    await vi.waitFor(() =>
      expect([copy.selectionStart, copy.selectionEnd]).toEqual([0, copy.value.length]),
    );
    expect(dialog().querySelector('[role=status]')?.textContent).not.toContain('Copied');
    await close();
    await open();
    expect(box().value).toBe('The list jumps.');
  });

  it('keeps the text when closed, until it has been copied', async () => {
    await start('/squad');
    await open();
    await write('First');
    await close();
    await open();
    expect(box().value).toBe('First');

    await press(button('Copy text', dialog()));
    await write('First and more');
    await close();
    await open();
    expect(box().value).toBe('First and more');

    await press(button('Copy text', dialog()));
    expect(box().value).toBe('First and more');
    await close();
    await open();
    expect(box().value).toBe('');
  });

  it('keeps the text after GitHub, where it may not have been posted, and offers to clear it', async () => {
    await start('/squad');
    await open();
    await write('The list jumps.');
    // No tab in jsdom.
    dialog().addEventListener('click', (e) => e.preventDefault(), { once: true });
    await press(link());
    expect(link().target).toBe('_blank');
    expect(dialog().querySelector('[role=status]')?.textContent).toContain('isn’t posted until');
    await close();
    await open();
    expect(box().value).toBe('The list jumps.');
    await press(button('Clear the text', dialog()));
    expect(box().value).toBe('');
    expect(document.activeElement).toBe(box());
  });

  it('says when the end will not fit on GitHub', async () => {
    await start('/squad');
    await open();
    await write('Too much to say. '.repeat(1000));
    expect(dialog().querySelector('#feedback-problem')?.textContent).toContain('Too long');
  });

  it('gives the focus back to what opened it', async () => {
    await start('/squad');
    const rail = button('Send feedback', el.querySelector('.rail')!);
    await open(rail);
    expect(dialog().contains(document.activeElement)).toBe(true);
    await close();
    await vi.waitFor(() => expect(document.activeElement).toBe(rail));

    // From the help, which closes, to the button the help was opened with.
    const help = el.querySelector<HTMLElement>('.topbar .help-btn')!;
    await press(help);
    await vi.waitFor(() => expect(el.querySelector('#help-title')).not.toBeNull());
    await open(button('Send feedback', el.querySelector('dialog.help')!));
    expect(el.querySelector<HTMLDialogElement>('dialog.help')!.open).toBe(false);
    await close();
    await vi.waitFor(() => expect(document.activeElement).toBe(help));
  });

  it.each(['/guide', '/guide/privacy', '/settings'])('opens from %s too', async (url) => {
    await start(url);
    await open(button('Send feedback', el.querySelector('.guide, .settings')!));
    expect(dialog().open).toBe(true);
  });

  it('is offered when an import could not be read, without the file', async () => {
    await start('/import');
    const input = el.querySelector<HTMLInputElement>('.page input[type=file]')!;
    const file = new File(['<p>Private words</p>'], 'private-name.html');
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(el.querySelector('.import-error')).not.toBeNull());
    await open(button('Send feedback', el.querySelector('.import-stuck')!));
    expect(body()).toContain('Screen: Import from FM');
    expect(body()).not.toMatch(/private/i);
  });
});
