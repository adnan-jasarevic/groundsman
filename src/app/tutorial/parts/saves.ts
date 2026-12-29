import { SECOND_SAVE } from '../sample-squad';
import { TutorialPart } from '../steps';

const route = '/saves';

/** Everything here is only pointed at: the buttons would download, restore or delete. */
export const SAVES: TutorialPart = {
  id: 'saves',
  title: 'Saves & backup',
  about: 'Keep several saves, and back them up to a file.',
  screen: 'saves',
  before: (app) => app.addSave(SECOND_SAVE),
  steps: [
    {
      id: 'several',
      route,
      look: true,
      title: 'Several saves',
      target: ['.save-rows'],
      text: [
        'Each save has its own squad, lineups and shortlist. Open marks the one you’re working on.',
        'The buttons on this screen are switched off during the tutorial.',
      ],
      on: { short: { target: ['.save-row:first-child'] } },
    },
    {
      id: 'switch',
      route,
      look: true,
      title: 'Switch between them',
      target: ['app-save-switcher'],
      text: [
        'Press this on any screen to change to another save. Add save, in the same list, starts a new one.',
      ],
    },
    {
      id: 'backup',
      route,
      look: true,
      title: 'Back up',
      target: ['.side-panel[aria-labelledby="backup-heading"]'],
      text: [
        'Your saves are stored in this browser, and clearing its site data deletes them. So keep a backup.',
        'Back up everything puts all your saves and their lineups in one file.',
      ],
    },
    {
      id: 'restore',
      route,
      look: true,
      title: 'Restore',
      target: ['.side-panel[aria-labelledby="restore-heading"]'],
      text: [
        'Choose a backup file to get its saves back, here or in another browser.',
        'Nothing you have is replaced. A save that’s already here comes in as a copy marked “(restored)”.',
      ],
    },
    {
      id: 'one',
      route,
      look: true,
      title: 'One save at a time',
      target: ['.save-row:first-child'],
      text: [
        'You can also rename, back up or delete a single save.',
        'Deleting can’t be undone, so it asks you to type the save’s name first.',
      ],
    },
  ],
};
