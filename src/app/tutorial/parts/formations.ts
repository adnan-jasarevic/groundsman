import { CustomFormation } from '../../domain/models';
import { SAMPLE_PLANS } from '../sample-squad';
import { TutorialApp, TutorialPart } from '../steps';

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

export const FORMATIONS: TutorialPart = {
  id: 'formations',
  title: 'Formations',
  about: 'Switch between formations, and build, change and delete your own.',
  before: (app) => app.setView('pitch'),
  steps: [
    {
      id: 'switch',
      route,
      title: 'Another formation',
      target: ['.controls .field:first-child'],
      text: [
        'This list changes the formation. Each one keeps its own lineup, so you lose nothing by switching.',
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
      id: 'build',
      route,
      title: 'Build your own',
      target: ['.controls [aria-label="New formation"]'],
      text: [
        'New makes a formation of your own, starting from the one you have open. To move a place, take it off first and then pick another.',
      ],
      task: {
        text: 'Press New, move a place or two and press Add formation.',
        done: (app) => own(app).length > (app.was.save.formations ?? []).length,
        after: 'It’s in use now. You’ll find it in the list under Yours.',
        then: ['.controls .field:first-child'],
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
      before: openOwn,
    },
    {
      id: 'delete',
      route,
      title: 'Delete it',
      target: ['.controls [aria-label="Edit formation"]'],
      text: ['Delete formation is at the bottom of the same sheet. Its lineup goes with it.'],
      task: {
        text: 'Press Edit, then Delete formation.',
        done: (app) => own(app).length < (app.was.save.formations ?? []).length,
        after: 'It’s gone, and a preset is open again. Undo brings it back with its lineup.',
        then: ['.notice .text-btn'],
      },
      before: openOwn,
    },
  ],
};
