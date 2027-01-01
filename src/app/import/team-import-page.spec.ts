import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { App } from '../app';
import { routes } from '../app.routes';
import { Player, SaveFile, YouthTeam } from '../domain/models';
import { PlanStore, SAVE } from '../state/plan-store';

const player = (name: string, team?: YouthTeam): Player => ({
  id: name.toLowerCase().replace(' ', '-'),
  name,
  age: 18,
  nationality: 'EST',
  positions: { ST: 4 },
  ability: 3,
  potential: 4,
  ...(team ? { team } : {}),
});
const csv = (...names: string[]) =>
  ['Player,Position,Best Pos,Age', ...names.map((n) => `${n},ST (C),ST (C),18`)].join('\n');

describe('Importing a team', () => {
  let router: Router;
  let store: PlanStore;

  const mine: SaveFile = {
    ...FICTIONAL_SAVE,
    id: 's-a',
    sample: undefined,
    shortlist: [],
    players: [
      player('First A'),
      player('First B'),
      player('First C'),
      player('Young A', 'u21'),
      player('Young B', 'u21'),
    ],
  };

  async function load(text: string, url = '/import') {
    const fixture = TestBed.createComponent(App);
    const el = fixture.nativeElement as HTMLElement;
    const press = async (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      await fixture.whenStable();
    };
    const pick = async (selector: string, value: string) => {
      const select = el.querySelector<HTMLSelectElement>(selector)!;
      select.value = value;
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    await router.navigateByUrl(url);
    await fixture.whenStable();
    await press('.paste .text-btn');
    const box = el.querySelector('textarea')!;
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await press('.paste .btn');
    return { fixture, el, press, pick };
  }

  const words = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim();
  const headings = (el: HTMLElement) => [...el.querySelectorAll('.board-col h2')].map(words);
  const team = (el: HTMLElement) => el.querySelector<HTMLSelectElement>('#file-team')!.value;
  const button = (el: HTMLElement) => words(el.querySelector('.import-foot .btn.primary'));

  beforeEach(() => {
    localStorage.clear();
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), { provide: SAVE, useValue: null }],
    });
    router = TestBed.inject(Router);
    store = TestBed.inject(PlanStore);
  });

  it('suggests the team, and says when the chosen one would be gone', async () => {
    store.applyImport(mine, [], true);
    const { fixture, el, pick } = await load(csv('Young A', 'Young B', 'New One'));
    expect(team(el)).toBe('u21');
    expect(words(el.querySelector('#team-hint'))).toContain('Suggested');
    expect(headings(el)).toEqual(['1Arriving', '2Staying', '0Leaving']);
    expect(el.querySelector('.team-check p')).toBeNull();
    expect(button(el)).toBe('Import 3 players');

    await pick('#file-team', 'first');
    expect(headings(el)[2]).toBe('3Leaving');
    expect(words(el.querySelector('.team-check'))).toContain('None of your 3 first-team players');
    expect(words(el.querySelector('#other-team'))).toBe('2 players are in another team');
    fixture.destroy();
  });

  it('keeps the places of a player sent down, and forgets the answer with the team', async () => {
    store.applyImport(mine, [], true);
    const { fixture, el, press, pick } = await load(csv('First A', 'First B'));
    expect(headings(el)[2]).toBe('1Leaving');
    expect(el.querySelector('#other-team')).toBeNull();
    const options = [...el.querySelectorAll('.leaving option')].map(words);
    expect(options[0]).toBe('Left the club');
    expect(options).toContain('Moved to U21');
    expect(options).not.toContain('Moved to First team');

    await pick('.leaving .team-pick', 'u21');
    expect(headings(el)[2]).toBe('0Leaving 1 moved to another team');
    await pick('#file-team', 'u18');
    await pick('#file-team', 'first');
    expect(headings(el)[2]).toBe('1Leaving');

    await pick('.leaving .team-pick', 'u21');
    // Until the lineup is arranged by hand it follows the first team.
    expect(words(el.querySelector('.leaving .places'))).toContain('Leaves ST');
    const free = Object.entries(store.plan().slots).find(([, ids]) => !ids.includes('first-c'))!;
    store.addTo('first-c', free[0]);
    await fixture.whenStable();
    expect(words(el.querySelector('.leaving .places'))).toContain('Keeps ');
    const places = store.slotsOf('first-c');
    expect(places).toHaveLength(2);
    await press('.import-foot .btn.primary');
    expect(store.byId().get('first-c')!.team).toBe('u21');
    expect(store.slotsOf('first-c')).toEqual(places);
    expect(store.save().players).toHaveLength(5);
    fixture.destroy();
  });

  it('moves the ticked players of another team', async () => {
    store.applyImport(mine, [], true);
    const { fixture, el, press } = await load(
      csv('First A', 'First B', 'First C', 'Young A', 'Young B'),
    );
    expect(team(el)).toBe('first');
    const ticks = () =>
      [...el.querySelectorAll<HTMLInputElement>('.yours-teams input')].map((t) => t.checked);
    expect(ticks()).toEqual([false, false]);
    await press('.yours-head .text-btn');
    expect(ticks()).toEqual([true, true]);
    await press('.yours-teams li:last-child input');
    expect(ticks()).toEqual([true, false]);
    await press('.import-foot .btn.primary');
    expect(store.byId().get('young-a')!.team).toBeUndefined();
    expect(store.byId().get('young-b')!.team).toBe('u21');
    fixture.destroy();
  });

  it('gives each new player of a whole club a team, or all of them one', async () => {
    const { fixture, el, press, pick } = await load(csv('A A', 'B B', 'C C'));
    expect(team(el)).toBe('first');
    expect(el.querySelector('.team-pick')).toBeNull();
    await pick('#file-team', 'club');
    const picked = () =>
      [...el.querySelectorAll<HTMLSelectElement>('.arriving .board-rows select')].map(
        (s) => s.value,
      );
    expect(picked()).toEqual(['first', 'first', 'first']);
    await pick('#all-new-in', 'u18');
    expect(picked()).toEqual(['u18', 'u18', 'u18']);
    const club = el.querySelector<HTMLInputElement>('.import-field input[type=text]')!;
    club.value = 'Harju Athletic';
    club.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(words(el.querySelector('.import-foot'))).toContain('start on the bench');
    await pick('.arriving .board-rows li:first-child select', 'first');
    expect(picked()).toEqual(['first', 'u18', 'u18']);
    expect(el.querySelector<HTMLSelectElement>('#all-new-in')!.value).toBe('');
    expect(words(el.querySelector('.import-foot'))).toContain('first depth chart');
    await press('.import-foot .btn.primary');
    expect(store.save().players.map((p) => p.team)).toEqual([undefined, 'u18', 'u18']);
    fixture.destroy();
  });

  it('asks nothing about teams for a shortlist', async () => {
    store.applyImport(mine, [], true);
    const { fixture, el } = await load(csv('New One'), '/import?as=shortlist');
    expect(el.querySelector('#file-team')).toBeNull();
    fixture.destroy();
  });
});
