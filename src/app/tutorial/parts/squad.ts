import { TutorialApp, TutorialPart } from '../steps';

const route = '/squad';

const ROWS = '.sq tbody tr:not(.group)';
const rowOf = (name: string) => `.sq tr:has([aria-label="Edit ${name}"])`;
const has = (app: TutorialApp, id: string) => app.store.save().players.some((p) => p.id === id);

export const SQUAD: TutorialPart = {
  id: 'squad',
  title: 'Squad',
  about: 'Find, sort, edit, add and remove players.',
  screen: 'squad',
  fresh: true,
  steps: [
    {
      id: 'list',
      route,
      title: 'Everyone at the club',
      target: [rowOf('Davor Klisan')],
      text: [
        'All your players are here, by position. The blocks after the contract show which seasons it still covers.',
        'In the plan says where someone plays in the lineup you have open.',
      ],
      on: {
        narrow: {
          text: [
            'All your players are here, by position. The blocks after the contract show which seasons it still covers.',
          ],
        },
        phone: {
          text: [
            'All your players are here, by position, with age, ability and the year the contract ends.',
          ],
        },
      },
    },
    {
      id: 'find',
      route,
      title: 'Find a player',
      target: ['.squad-tools .search'],
      text: [
        'Type part of a name, or a nation such as ENG. The buttons next to it show one group of positions.',
      ],
      task: {
        text: 'Type kli.',
        done: (app) => app.count(ROWS) < app.store.save().players.length,
        after: 'Clear the box to see everyone again.',
      },
      on: {
        phone: {
          text: [
            'Type part of a name, or a nation such as ENG. The buttons below show one group of positions.',
          ],
        },
      },
    },
    {
      id: 'sort',
      route,
      title: 'Sort the list',
      target: ['.sq thead'],
      text: [
        'Press a heading to sort by it, and again to turn the order round. A third press goes back to the usual order.',
      ],
      task: {
        text: 'Press Age.',
        done: (app) => app.count('.sq th[aria-sort]') > 0,
        after: 'Every group is sorted on its own, so goalkeepers stay with goalkeepers.',
      },
    },
    {
      id: 'edit',
      route,
      title: 'Edit a player',
      target: ['[aria-label="Edit Davor Klisan"]'],
      text: ['The pencil opens everything about a player, to correct it or keep it up to date.'],
      task: {
        text: 'Press the pencil beside Klisan, change something and press Save changes.',
        done: (app) =>
          has(app, 'klisan') &&
          JSON.stringify(app.store.byId().get('klisan')) !==
            JSON.stringify(app.was.save.players.find((p) => p.id === 'klisan')),
        after:
          'Klisan is marked Edited. The next import keeps your change, and tells you if FM says something else.',
        then: [rowOf('Davor Klisan')],
      },
      needs: (app) => has(app, 'klisan'),
    },
    {
      id: 'add',
      route,
      title: 'Add a player',
      target: ['.squad-tools .btn.primary'],
      text: [
        'Add player is for anyone who isn’t in your export. A name, an age and one position are enough.',
        'Players you add stay when you import again.',
      ],
    },
    {
      id: 'remove',
      route,
      title: 'Remove a player',
      target: ['[aria-label="Remove Gareth Pennick from the squad"]'],
      text: ['The − takes a player out of the squad and off every lineup.'],
      task: {
        text: 'Press − beside Pennick.',
        done: (app) => !has(app, 'pennick'),
        after:
          'Undo brings Pennick back. After that, the next import leaves Pennick out too, unless you choose Bring back.',
        then: ['.squad-notice .text-btn'],
      },
      on: {
        phone: {
          target: ['[aria-label="Edit Gareth Pennick"]'],
          text: ['Remove player takes someone out of the squad and off every lineup.'],
          task: {
            text: 'Press the pencil beside Pennick. Remove player is at the bottom.',
            done: (app) => !has(app, 'pennick'),
            after:
              'Undo brings Pennick back. After that, the next import leaves Pennick out too, unless you choose Bring back.',
            then: ['.squad-notice .text-btn'],
          },
        },
      },
      needs: (app) => has(app, 'pennick'),
    },
  ],
};
