import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { FICTIONAL_HEADERS, FICTIONAL_ROWS, toFmText } from '../../testing/fm-exports';
import { App } from '../app';
import { routes } from '../app.routes';
import { PlanStore, SAVE } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';

describe('Import from FM', () => {
  let router: Router;

  async function open(url: string) {
    const fixture = TestBed.createComponent(App);
    await router.navigateByUrl(url);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => {
    localStorage.clear();
    // jsdom has no modal dialogs, and the tutorial is offered in one.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), { provide: SAVE, useValue: null }],
    });
    router = TestBed.inject(Router);
  });

  it('sends a first-time visitor to the import screen', async () => {
    const { el } = await open('/depth-chart');
    expect(router.url).toBe('/import');
    expect(el.querySelector('h1')?.textContent).toContain('Import from FM');
    expect(el.querySelector('.save')).toBeNull();
  });

  it('reads a pasted export, previews it and imports it', async () => {
    const { fixture, el } = await open('/import');
    (el.querySelector('.paste .text-btn') as HTMLButtonElement).click();
    await fixture.whenStable();

    const box = el.querySelector('textarea')!;
    box.value = toFmText(FICTIONAL_HEADERS, FICTIONAL_ROWS);
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    (el.querySelector('.paste .btn') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(el.querySelector('.file-chip')?.textContent).toContain('FM27 text export · 8 players');
    expect(el.querySelector('.board-col h2')?.textContent).toContain('8');
    const seasonInput = el.querySelector('input[type=number]') as HTMLInputElement;
    expect(seasonInput.value).toBe('2048');
    const seasons = el.querySelector('.segmented:has([name=season-style])')!;
    expect(seasons.querySelector('.on')?.textContent).toContain('2048 (season in one year)');
    expect(seasons.querySelector('label')?.textContent).toContain('2048/49');

    const importBtn = el.querySelector('.import-foot .btn.primary') as HTMLButtonElement;
    expect(importBtn.disabled).toBe(true); // no club yet

    const club = el.querySelector('input[type=text]') as HTMLInputElement;
    club.value = 'Harju Athletic';
    club.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(importBtn.disabled).toBe(false);
    importBtn.click();
    await fixture.whenStable();

    expect(router.url).toBe('/depth-chart');
    const store = TestBed.inject(PlanStore);
    expect(store.save().club).toBe('Harju Athletic');
    expect(store.seasonText(store.season())).toBe('2048');
    expect(
      TestBed.inject(SaveLibrary)
        .saves()
        .map((s) => s.players),
    ).toEqual([8]);
    expect(el.querySelector('.save')?.textContent).toContain('Harju Athletic');

    // The phone header's Import button hides itself on the import screen.
    expect(el.querySelector('.rail-import')?.classList.contains('on')).toBe(false);
    await router.navigateByUrl('/import');
    await fixture.whenStable();
    expect(el.querySelector('.rail-import')?.classList.contains('on')).toBe(true);
  });

  it('moves the focus to the file control after Choose another', async () => {
    const { fixture, el } = await open('/import');
    (el.querySelector('.paste .text-btn') as HTMLButtonElement).click();
    await fixture.whenStable();
    const box = el.querySelector('textarea')!;
    box.value = toFmText(FICTIONAL_HEADERS, FICTIONAL_ROWS);
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    (el.querySelector('.paste .btn') as HTMLButtonElement).click();
    await fixture.whenStable();

    const another = el.querySelector<HTMLButtonElement>('.file-chip .text-btn')!;
    another.focus();
    another.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(el.querySelector('.file-pick input'));
  });

  describe('with saves already here', () => {
    const save = (id: string, club: string) => ({
      ...FICTIONAL_SAVE,
      id,
      name: club,
      club,
      sample: undefined,
    });
    const chosen = (el: HTMLElement) => el.querySelector('.import-target .on')?.textContent?.trim();

    beforeEach(() => {
      const store = TestBed.inject(PlanStore);
      store.applyImport(save('s-b', 'Bravo'), [], true);
      store.applyImport(save('s-a', 'Alpha'), [], true);
    });

    it('turns to a new save when Add save is pressed on this screen', async () => {
      const { fixture, el } = await open('/import');
      expect(chosen(el)).toBe('Update Alpha');
      await router.navigateByUrl('/import?as=new');
      await fixture.whenStable();
      expect(chosen(el)).toBe('New save');
      await router.navigateByUrl('/import');
      await fixture.whenStable();
      expect(chosen(el)).toBe('Update Alpha');
    });

    it('turns to a new save again after going back to the update by hand', async () => {
      const { fixture, el } = await open('/import?as=new');
      el.querySelector('.import-target input')!.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      expect(chosen(el)).toBe('Update Alpha');
      await router.navigateByUrl('/import?as=new');
      await fixture.whenStable();
      expect(chosen(el)).toBe('New save');
    });

    describe('and the season they are in', () => {
      const typed = {
        ...FICTIONAL_SAVE.players[0],
        id: 'm-1',
        name: 'Typed In',
        age: 20,
        added: true,
      };
      const csv = (...ends: string[]) =>
        [
          'Player,Position,Age,Expires',
          ...ends.map((end, i) => `Player ${'ABC'[i]},ST (C),2${i},${end}`),
        ].join('\n');
      const seasonBox = (el: HTMLElement) =>
        el.querySelector<HTMLInputElement>('input[aria-describedby="season-hint"]')!;
      const chosenStyle = (el: HTMLElement) =>
        el.querySelector('.segmented:has([name=season-style]) .on')?.textContent;

      async function preview(url: string, text: string) {
        const page = await open(url);
        page.el.querySelector<HTMLButtonElement>('.paste .text-btn')!.click();
        await page.fixture.whenStable();
        const box = page.el.querySelector('textarea')!;
        box.value = text;
        box.dispatchEvent(new Event('input'));
        await page.fixture.whenStable();
        page.el.querySelector<HTMLButtonElement>('.paste .btn')!.click();
        await page.fixture.whenStable();
        return page;
      }

      beforeEach(() => {
        TestBed.inject(PlanStore).applyImport(
          { ...save('s-a', 'Alpha'), currentSeason: 2030, seasonStyle: 'split', players: [typed] },
          [],
          false,
        );
      });

      it('never changes it, whenever the contracts in the export end', async () => {
        const store = TestBed.inject(PlanStore);
        for (const ends of [
          ['30/06/2033', '30/06/2034'],
          ['30/06/2029', '30/06/2032'],
          ['30/11/2031', '30/11/2032'],
        ]) {
          const { fixture, el } = await preview('/import', csv(...ends));
          expect(seasonBox(el).value).toBe('2030');
          expect(chosenStyle(el)).toContain('2030/31');
          expect(el.querySelector('#same-season')).toBeNull();
          el.querySelector<HTMLButtonElement>('.import-foot .btn.primary')!.click();
          await fixture.whenStable();
          expect(store.save()).toMatchObject({ currentSeason: 2030, seasonStyle: 'split' });
          expect(store.byId().get('m-1')!.age).toBe(20);
          fixture.destroy();
        }
      });

      it('moves on when the user says so', async () => {
        const { fixture, el } = await preview('/import', csv('30/06/2033'));
        seasonBox(el).value = '2031';
        seasonBox(el).dispatchEvent(new Event('input'));
        await fixture.whenStable();
        expect(el.querySelector('#same-season')).not.toBeNull();
        el.querySelector<HTMLButtonElement>('.import-foot .btn.primary')!.click();
        await fixture.whenStable();
        const store = TestBed.inject(PlanStore);
        expect(store.save().currentSeason).toBe(2031);
        expect(store.byId().get('m-1')!.age).toBe(21);
      });

      it('guesses it for a new save only', async () => {
        const { fixture, el } = await preview('/import?as=new', csv('30/11/2041'));
        expect(seasonBox(el).value).toBe('2041');
        expect(chosenStyle(el)).toContain('one year');
        el.querySelector<HTMLInputElement>('.import-target input')!.dispatchEvent(
          new Event('change'),
        );
        await fixture.whenStable();
        expect(chosen(el)).toBe('Update Alpha');
        expect(seasonBox(el).value).toBe('2030');
        expect(chosenStyle(el)).toContain('2030/31');
      });

      it('follows a season started in the meantime', async () => {
        const { fixture, el } = await preview('/import', csv('30/06/2033'));
        const store = TestBed.inject(PlanStore);
        store.startSeason({ ...store.save(), currentSeason: 2031 }, []);
        await fixture.whenStable();
        expect(seasonBox(el).value).toBe('2031');
      });
    });

    it('starts a new save when the one it was for is deleted during a preview', async () => {
      const { fixture, el } = await open('/import');
      el.querySelector<HTMLButtonElement>('.paste .text-btn')!.click();
      await fixture.whenStable();
      const box = el.querySelector('textarea')!;
      box.value = toFmText(FICTIONAL_HEADERS, FICTIONAL_ROWS);
      box.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      el.querySelector<HTMLButtonElement>('.paste .btn')!.click();
      await fixture.whenStable();
      TestBed.inject(PlanStore).deleteSave('s-a');
      await fixture.whenStable();
      expect(chosen(el)).toBe('New save');
      expect(el.textContent).toContain('Alpha was deleted in another tab');
    });

    it('never takes the club typed for a new save into an update', async () => {
      const { fixture, el } = await open('/import');
      (el.querySelector('.paste .text-btn') as HTMLButtonElement).click();
      await fixture.whenStable();
      const box = el.querySelector('textarea')!;
      box.value = toFmText(FICTIONAL_HEADERS, FICTIONAL_ROWS);
      box.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      (el.querySelector('.paste .btn') as HTMLButtonElement).click();
      await fixture.whenStable();
      const club = el.querySelector('.import-field input[type=text]') as HTMLInputElement;
      const [update, asNew] = el.querySelectorAll<HTMLInputElement>('.import-target input');
      const pick = async (choice: HTMLInputElement) => {
        choice.dispatchEvent(new Event('change'));
        await fixture.whenStable();
      };

      await pick(asNew);
      expect(club.value).toBe('');
      club.value = 'Harju Athletic';
      club.dispatchEvent(new Event('input'));
      await pick(update);
      expect(club.value).toBe('Alpha');
      await pick(asNew);
      expect(club.value).toBe('Harju Athletic');
      await pick(update);
      (el.querySelector('.import-foot .btn.primary') as HTMLButtonElement).click();
      await fixture.whenStable();
      expect(TestBed.inject(PlanStore).save()).toMatchObject({ id: 's-a', club: 'Alpha' });
    });

    it("takes the other save's club when it is opened during a preview", async () => {
      const { fixture, el } = await open('/import');
      (el.querySelector('.paste .text-btn') as HTMLButtonElement).click();
      await fixture.whenStable();
      const box = el.querySelector('textarea')!;
      box.value = toFmText(FICTIONAL_HEADERS, FICTIONAL_ROWS);
      box.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      (el.querySelector('.paste .btn') as HTMLButtonElement).click();
      await fixture.whenStable();
      const club = el.querySelector('.import-field input[type=text]') as HTMLInputElement;
      expect(club.value).toBe('Alpha');

      const store = TestBed.inject(PlanStore);
      store.switchTo('s-b');
      await fixture.whenStable();
      expect(chosen(el)).toBe('Update Bravo');
      expect(club.value).toBe('Bravo');
      (el.querySelector('.import-foot .btn.primary') as HTMLButtonElement).click();
      await fixture.whenStable();
      expect(store.save()).toMatchObject({ id: 's-b', name: 'Bravo', club: 'Bravo' });
    });
  });

  describe('and the game it is from', () => {
    const noDates = 'Player,Position,Age\nBo Ek,ST (C),20';
    const seasonBox = (el: HTMLElement) =>
      el.querySelector<HTMLInputElement>('input[aria-describedby="season-hint"]')!;
    const chosenGame = (el: HTMLElement) =>
      el.querySelector('.segmented:has([name=import-game]) .on')?.textContent?.trim();
    const pick = (el: HTMLElement, game: string) =>
      [...el.querySelectorAll('.segmented:has([name=import-game]) label')]
        .find((l) => l.textContent?.trim() === game)!
        .querySelector('input')!
        .dispatchEvent(new Event('change'));

    async function preview(text: string) {
      const page = await open('/import');
      page.el.querySelector<HTMLButtonElement>('.paste .text-btn')!.click();
      await page.fixture.whenStable();
      const box = page.el.querySelector('textarea')!;
      box.value = text;
      box.dispatchEvent(new Event('input'));
      await page.fixture.whenStable();
      page.el.querySelector<HTMLButtonElement>('.paste .btn')!.click();
      await page.fixture.whenStable();
      return page;
    }

    async function confirm({ fixture, el }: Awaited<ReturnType<typeof preview>>) {
      el.querySelector<HTMLButtonElement>('.import-foot .btn.primary')!.click();
      await fixture.whenStable();
      return TestBed.inject(PlanStore).save();
    }

    it('is FM27 for a new save until another is picked', async () => {
      const page = await preview(noDates);
      const { fixture, el } = page;
      expect(chosenGame(el)).toBe('FM27');
      expect(seasonBox(el).value).toBe('2026');

      pick(el, 'FM24');
      await fixture.whenStable();
      expect(chosenGame(el)).toBe('FM24');
      expect(el.querySelector('.file-chip')?.textContent).toContain('FM24 CSV export · 1 player');
      // With no contract dates, the season is the game's first.
      expect(seasonBox(el).value).toBe('2023');
      expect(el.querySelector('#season-hint')?.textContent).toContain('no contract dates');

      const club = el.querySelector<HTMLInputElement>('.import-field input[type=text]')!;
      club.value = 'Harju Athletic';
      club.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(await confirm(page)).toMatchObject({ game: 'FM24', currentSeason: 2023 });
    });

    it('takes the season from contract dates before the game', async () => {
      const { fixture, el } = await preview(
        'Player,Position,Age,Expires\nBo Ek,ST (C),20,30/06/2031',
      );
      pick(el, 'FM24');
      await fixture.whenStable();
      expect(seasonBox(el).value).toBe('2030');
      expect(el.querySelector('#season-hint')?.textContent).toContain('earliest contract end');
    });

    it("stays the save's own on an update, unless another is picked", async () => {
      const mine = { ...FICTIONAL_SAVE, id: 's-a', game: 'FM24' as const, sample: undefined };
      TestBed.inject(PlanStore).applyImport(mine, [], true);
      const first = await preview(noDates);
      expect(chosenGame(first.el)).toBe('FM24');
      expect(first.el.querySelector('.file-chip')?.textContent).toContain('FM24 CSV export');
      expect(await confirm(first)).toMatchObject({ id: 's-a', game: 'FM24' });
      first.fixture.destroy();

      const second = await preview(noDates);
      pick(second.el, 'FM26');
      await second.fixture.whenStable();
      expect(await confirm(second)).toMatchObject({
        id: 's-a',
        game: 'FM26',
        currentSeason: mine.currentSeason,
      });
    });

    it('says when the file has an Ability column with nothing in it', async () => {
      const notice = 'This file has no ability stars.';
      const problems = async (...lines: string[]) => {
        const { fixture, el } = await preview(lines.join('\n'));
        const text = el.querySelector('.import-problems')?.textContent ?? '';
        fixture.destroy();
        return text;
      };
      const headers = 'Player,Position,Age,Ability,Home-Grown Status,Best Pos';
      expect(await problems(headers, 'Bo Ek,ST (C),20,,,', 'Al Ny,GK,21,-,,')).toContain(notice);
      expect(await problems(headers, 'Bo Ek,ST (C),20,3.0,,', 'Al Ny,GK,21,,,')).not.toContain(
        notice,
      );
    });
  });

  it("warns when an uploaded file's letters had to be guessed", async () => {
    const { el } = await open('/import');
    const bytes = new Uint8Array(
      [...'Player,Position,Age\nBo \u00d6st,ST,20'].map((c) => c.charCodeAt(0)),
    );
    const input = el.querySelector<HTMLInputElement>('.file-pick input')!;
    Object.defineProperty(input, 'files', {
      value: [{ name: 'squad.csv', size: bytes.length, arrayBuffer: async () => bytes.buffer }],
    });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(el.querySelector('.file-chip')).not.toBeNull());
    expect(el.querySelector('.board-row strong')?.textContent).toBe('Bo Öst');
    expect(el.querySelector('.import-problems li')?.textContent).toContain("isn't saved as UTF-8");
  });

  it('says when it had to line up the headers', async () => {
    const { fixture, el } = await open('/import');
    (el.querySelector('.paste .text-btn') as HTMLButtonElement).click();
    await fixture.whenStable();
    const box = el.querySelector('textarea')!;
    box.value = toFmText([...FICTIONAL_HEADERS].reverse(), FICTIONAL_ROWS);
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    (el.querySelector('.paste .btn') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(el.querySelector('.file-chip')?.textContent).toContain('8 players');
    expect(el.querySelector('.import-problems li')?.textContent).toContain('lined them up');
  });

  it('explains what is wrong with an export it cannot use', async () => {
    const { fixture, el } = await open('/import');
    (el.querySelector('.paste .text-btn') as HTMLButtonElement).click();
    await fixture.whenStable();
    const box = el.querySelector('textarea')!;
    box.value = 'Name,Club\nSomeone,Somewhere';
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    (el.querySelector('.paste .btn') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(el.querySelector('.import-error')?.textContent).toContain(
      'The export has no Position or Age columns.',
    );
  });
});
