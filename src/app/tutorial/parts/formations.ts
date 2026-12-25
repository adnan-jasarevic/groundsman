import { CustomFormation } from '../../domain/models';
import { SAMPLE_PLANS } from '../sample-squad';
import { TutorialApp, TutorialPart, TutorialTask } from '../steps';

const route = '/depth-chart';

const own = (app: TutorialApp) => app.store.save().formations ?? [];

/** For anyone who starts at a step about a formation of their own without having made one. */
const NARROW: CustomFormation = {
  id: 'custom-tutorial',
  name: '4-2-2-2 (mine)',
  cells: ['d-0', 'd-1', 'd-3', 'd-4', 'dm-1', 'dm-3', 'am-0', 'am-4', 'st-1', 'st-3'],
};

const openOwn = (app: TutorialApp) => {
  if (app.store.formation().custom) return;
  app.store.saveFormation(own(app)[0] ?? NARROW);
};

/** Has a second lineup open, also for anyone who starts at that step. */
const openExtra = ({ store }: TutorialApp) => {
  const [first, ...more] = store.lineups();
  if (!more.length) store.addLineup('Lineup 2', 'copy');
  else if (store.lineupId() === first.id) store.openLineup(more[more.length - 1].id);
};

/* The tasks as a phone words them: the buttons have no names there, only icons. */

const addLineup: TutorialTask = {
  text: 'Press this button, then New lineup, and press Add lineup.',
  done: (app) => app.store.lineups().length > app.was.lineups,
  after:
    'It starts as a copy, so you can change it without touching First choice. The button shows which one is open.',
};

const build: TutorialTask = {
  text: 'Press +, move a place or two and press Add formation.',
  done: (app) => own(app).length > (app.was.save.formations ?? []).length,
  after: 'It’s in use now. You’ll find it in the list under Yours.',
  then: ['.controls .field:first-child'],
};

const remove: TutorialTask = {
  text: 'Press the pencil, then Delete formation.',
  done: (app) => own(app).length < (app.was.save.formations ?? []).length,
  after: 'It’s gone, and a preset is open again. Undo brings it back with its lineups.',
  then: ['.notice .text-btn'],
};

export const FORMATIONS: TutorialPart = {
  id: 'formations',
  title: 'Formations & lineups',
  about: 'Switch formation, keep several lineups for one, and build your own.',
  before: (app) => app.setView('pitch'),
  steps: [
    {
      id: 'switch',
      route,
      title: 'Another formation',
      target: ['.controls .field:first-child'],
      text: [
        'This list changes the formation. Each one keeps its own lineups, so you lose nothing by switching.',
      ],
      task: {
        text: 'Pick another formation.',
        done: (app) => app.store.formationId() !== app.was.formationId,
        after:
          'A formation you haven’t used yet is filled in from the squad. Your lineup in the first one is still there.',
      },
      needs: (app) => app.store.formationId() === SAMPLE_PLANS.formationId,
    },
    {
      id: 'lineups',
      route,
      title: 'Several lineups',
      target: ['.lu-panel', '.lu-open'],
      text: [
        'A formation can have more than one lineup, such as a first choice and a cup team. What you have now is First choice.',
      ],
      task: { ...addLineup, text: 'Press Lineups, then New lineup, and press Add lineup.' },
      on: { phone: { task: addLineup } },
      needs: (app) => app.store.lineups().length === 1,
    },
    {
      id: 'open-lineup',
      route,
      title: 'Open another lineup',
      target: ['.lu-panel', '.lu-open'],
      text: [
        'The same button switches between lineups, and renames or deletes the open one.',
        'The flags, the bench, Season timeline and Shortlist all go by the lineup you have open.',
      ],
      task: {
        text: 'Press it and pick First choice.',
        done: (app) => app.store.lineupId() !== app.was.lineupId,
        after: 'Each lineup is as you left it. They all share one squad.',
      },
      before: openExtra,
    },
    {
      id: 'build',
      route,
      title: 'Build your own',
      target: ['.controls [aria-label="New formation"]'],
      text: [
        'New makes a formation of your own, starting from the one you have open. To move a place, take it off first and then pick another.',
      ],
      task: { ...build, text: 'Press New, move a place or two and press Add formation.' },
      on: {
        phone: {
          text: [
            'The + makes a formation of your own, starting from the one you have open. To move a place, take it off first and then pick another.',
          ],
          task: build,
        },
      },
      needs: (app) => !app.store.formation().custom,
    },
    {
      id: 'edit',
      route,
      title: 'Change it later',
      target: ['.controls [aria-label="Edit formation"]'],
      text: [
        'With one of your own open, New turns into Edit. There you can rename it or move its places.',
        'Presets can’t be changed, but you can start your own from any of them.',
      ],
      on: {
        phone: {
          text: [
            'With one of your own open, the + turns into a pencil. It lets you rename the formation or move its places.',
            'Presets can’t be changed, but you can start your own from any of them.',
          ],
        },
      },
      before: openOwn,
    },
    {
      id: 'delete',
      route,
      title: 'Delete it',
      target: ['.controls [aria-label="Edit formation"]'],
      text: ['Delete formation is at the bottom of the same sheet. Its lineups go with it.'],
      task: { ...remove, text: 'Press Edit, then Delete formation.' },
      on: { phone: { task: remove } },
      before: openOwn,
    },
  ],
};
