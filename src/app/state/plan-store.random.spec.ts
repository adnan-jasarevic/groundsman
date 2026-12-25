import { TestBed } from '@angular/core/testing';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { cellId, GRID_ROWS, OUTFIELD } from '../domain/formations';
import { Player, SaveFile } from '../domain/models';
import { GAP } from '../domain/tiers';
import { PlanStore } from './plan-store';
import { readPlans, readSave } from './save-storage';

/** Random numbers from a seed, so a failure can be repeated. */
function randomFrom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Takes a player, or anyone gone with an import, out of the squad on purpose. */
const REMOVES = ['removePlayer', 'removeTarget', 'import', 'switchSave', 'undo'];

describe('PlanStore after random actions', () => {
  function run(seed: number, steps: number): void {
    localStorage.clear();
    TestBed.resetTestingModule();
    let store = TestBed.inject(PlanStore);
    for (const id of ['a', 'b']) {
      store.startByHand({ ...copy(FICTIONAL_SAVE), id, name: id, sample: undefined } as SaveFile);
      TestBed.tick();
    }

    const random = randomFrom(seed);
    const below = (n: number) => Math.floor(random() * n);
    const pick = <T>(from: readonly T[]): T => from[below(from.length)];
    const anyone = () => pick([...store.byId().keys()]);
    const slot = () => pick(store.formation().slots).id;
    const cells = () => {
      const free = GRID_ROWS.flatMap((row) => [0, 1, 2, 3, 4].map((col) => cellId(row, col)));
      return Array.from({ length: OUTFIELD }, () => free.splice(below(free.length), 1)[0]);
    };
    let added = 0;
    const someoneNew = (): Player => ({
      ...FICTIONAL_SAVE.players[below(28)],
      id: `new-${++added}`,
      ...(random() < 0.5 ? { target: true } : {}),
    });

    const actions: Record<string, () => void> = {
      move: () => {
        const id = anyone();
        const from = store.slotsOf(id)[0]?.slotId ?? null;
        const to = random() < 0.2 ? null : slot();
        store.move(id, from, to, below(store.tiers()), !!from && from !== to && random() < 0.5);
      },
      addTo: () => store.addTo(anyone(), slot()),
      addCover: () => store.addCover(anyone(), slot()),
      setTiers: () => store.setTiers(2 + below(4)),
      setFormation: () => store.setFormation(pick(store.formations()).id),
      addFormation: () =>
        store.saveFormation({ id: `own-${++added}`, name: 'Own', cells: cells() }),
      editFormation: () => {
        const own = store.save().formations ?? [];
        if (own.length) store.saveFormation({ ...pick(own), cells: cells() });
      },
      deleteFormation: () => store.deleteFormation(pick(store.formations()).id),
      resetPlan: () => store.resetPlan(),
      addPlayer: () => store.savePlayer(someoneNew()),
      editPlayer: () => store.savePlayer({ ...store.byId().get(anyone())!, ability: 1 }),
      removePlayer: () => store.removePlayer(anyone()),
      removeTarget: () => store.removeTarget(anyone()),
      signTarget: () => store.signTarget(anyone(), '2029-06-30'),
      import: () => {
        const save = store.save();
        const leaver = pick(save.players);
        const players = save.players.filter((p) => p !== leaver);
        store.applyImport({ ...save, players }, [leaver.id], false);
      },
      switchSave: () => store.switchTo(pick(['a', 'b'])),
      undo: () => store.undo()?.(),
    };

    const state = () => copy({ ...store.entry(), shown: store.plan() });
    for (let step = 0; step < steps; step++) {
      const name = pick(Object.keys(actions));
      const at = `seed ${seed}, step ${step}, ${name}`;
      const before = state();
      const undoBefore = store.undo();
      actions[name]();
      TestBed.tick();

      const { save, plans } = store.entry();
      const ids = [...save.players, ...save.shortlist].map((p) => p.id);
      expect(new Set(ids).size, `${at}: nobody is in the save twice`).toBe(ids.length);
      if (!REMOVES.includes(name)) {
        const had = [...before.save.players, ...before.save.shortlist].map((p) => p.id);
        expect(ids, `${at}: nobody is lost`).toEqual(expect.arrayContaining(had));
      }
      for (const plan of Object.values(plans.plans)) {
        for (const tiers of Object.values(plan.slots)) {
          const placed = tiers.filter((id) => id !== GAP);
          expect(new Set(placed).size, `${at}: once per position`).toBe(placed.length);
          expect(ids, `${at}: every place has a player`).toEqual(expect.arrayContaining(placed));
          expect(tiers.at(-1), `${at}: no open tier at the end`).not.toBe(GAP);
        }
      }
      expect(copy(readSave(save.id)), `${at}: squad stored`).toEqual(copy(save));
      expect(copy(readPlans(save.id)), `${at}: plans stored`).toEqual(copy(plans));

      const undo = store.undo();
      if (undo && undo !== undoBefore && random() < 0.5) {
        undo();
        TestBed.tick();
        expect(state(), `${at}: undone`).toEqual(before);
      }
      if (step % 20 === 19) {
        const open = state();
        TestBed.resetTestingModule();
        store = TestBed.inject(PlanStore);
        expect(state(), `${at}: the same after a reload`).toEqual(open);
      }
    }
  }

  it('loses nobody, undoes exactly and stores what it shows', () => {
    for (let seed = 1; seed <= 10; seed++) run(seed, 60);
  });
});
