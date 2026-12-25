import { SCREEN_HELP } from '../../help/help-content';
import { routes } from '../../app.routes';
import { FORMATIONS } from '../../domain/formations';
import { isGap } from '../../domain/tiers';
import { SAMPLE_PLANS, SAMPLE_SAVE } from '../sample-squad';
import { Condition, CONDITIONS, StepWords, TutorialStep, wordsFor as fillWords } from '../steps';
import { PARTS } from '.';

const slotIds = FORMATIONS.find((f) => f.id === '4231w')!.slots.map((s) => s.id);
const steps = PARTS.flatMap((part) => part.steps.map((step) => ({ part, step })));
const wordsFor = (
  step: TutorialStep,
  holds: (c: Condition) => boolean,
  piece: 'shirt' | 'magnet',
) => fillWords(step, holds, piece, (id) => `[${id}]`);
const paths = routes.map((r) => `/${r.path}`);

describe('tutorial parts', () => {
  it('have ids of their own', () => {
    const ids = PARTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const part of PARTS) {
      const own = part.steps.map((s) => s.id);
      expect(new Set(own).size, part.id).toBe(own.length);
    }
  });

  it('only go to screens and parts that exist', () => {
    for (const { part, step } of steps) {
      expect(paths, `${part.id}/${step.id}`).toContain(step.route);
      for (const choice of step.choices ?? []) {
        if ('part' in choice) expect(PARTS.map((p) => p.id)).toContain(choice.part);
        if ('screen' in choice) expect(paths).toContain(choice.screen);
      }
    }
    for (const part of PARTS) if (part.screen) expect(SCREEN_HELP[part.screen]).toBeDefined();
  });

  it('only choose where to go next on the last step', () => {
    for (const part of PARTS) {
      expect(part.steps.slice(0, -1).some((s) => s.choices)).toBe(false);
      for (const who of ['new', 'returning']) {
        const own = part.steps.at(-1)!.choices;
        expect(!own || own.some((c) => !c.when || c.when === who), part.id).toBe(true);
      }
    }
  });

  it('only look at the screen where saves are kept', () => {
    for (const { part, step } of steps) {
      expect(!!step.look, `${part.id}/${step.id}`).toBe(step.route === '/saves');
    }
  });

  it('say what to do in a few short sentences, whatever the layout', () => {
    for (const { part, step } of steps) {
      const all: StepWords[] = [
        wordsFor(step, () => false, 'shirt'),
        ...CONDITIONS.map((c) => wordsFor(step, (held) => held === c, 'magnet')),
      ];
      for (const words of all) {
        const name = `${part.id}/${step.id}`;
        expect(words.title.length, name).toBeLessThan(40);
        expect(words.text.length, name).toBeLessThanOrEqual(2);
        const task = words.task ? [words.task.text, words.task.other, words.task.after] : [];
        const said = [...words.text, ...task].join(' ');
        expect(said, name).not.toContain('{');
        for (const [, id] of said.matchAll(/\[(\w+)\]/g)) expect(slotIds, name).toContain(id);
        expect(words.text.join(' ').length, name).toBeLessThan(260);
      }
    }
  });

  it('let the phone wording win over the touch wording', () => {
    const { step } = steps.find(({ step }) => step.id === 'bench')!;
    const words = wordsFor(step, (c) => c === 'phone' || c === 'touch' || c === 'narrow', 'shirt');
    expect(words.target).toEqual(['.board-sheet [data-drag="stapley"]']);
  });
});

describe('the sample squad', () => {
  const byId = new Map(SAMPLE_SAVE.players.map((p) => [p.id, p]));
  const { slots } = SAMPLE_PLANS.plans['4231w'];

  it('fills only positions of its formation, with players it has', () => {
    const formation = FORMATIONS.find((f) => f.id === '4231w')!;
    expect(Object.keys(slots).sort()).toEqual(formation.slots.map((s) => s.id).sort());
    for (const id of Object.values(slots).flat()) {
      if (!isGap(id)) expect(byId.has(id), id).toBe(true);
    }
  });

  it('is marked as made up and says when its dates are from', () => {
    expect(SAMPLE_SAVE.sample).toBe(true);
    for (const p of SAMPLE_SAVE.players) {
      expect(p.contractExpires! > SAMPLE_SAVE.dataAsOf, p.name).toBe(true);
    }
  });

  it('has everything the tutorial shows', () => {
    const placed = new Set(Object.values(slots).flat());
    expect(slots['dl']).toHaveLength(1);
    expect(slots['gk']).toHaveLength(3);
    expect(slots['dmr'].some(isGap)).toBe(true);
    expect(byId.get(slots['amr'][0])!.positions.AMR).toBeLessThan(3);
    expect(byId.get('klisan')).toMatchObject({ age: 34, contractExpires: '2027-06-30' });
    expect(SAMPLE_SAVE.players.some((p) => p.transferStatus === 'loaned-out')).toBe(true);
    expect(SAMPLE_SAVE.players.filter((p) => !placed.has(p.id)).length).toBeGreaterThan(1);
    expect(SAMPLE_SAVE.shortlist.length).toBeGreaterThan(1);
  });
});
