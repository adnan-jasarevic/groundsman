import { isGap } from '../../domain/tiers';
import { TutorialApp, TutorialPart } from '../steps';

const route = '/depth-chart';

const slot = (app: TutorialApp, id: string) => app.store.plan().slots[id] ?? [];

/** Someone is in a position who wasn't when the step started. */
const joined = (app: TutorialApp, id: string) =>
  slot(app, id).some((p) => !isGap(p) && !app.was.slots[id]?.includes(p));

/** Someone has left a position since the step started. */
const left = (app: TutorialApp, id: string) =>
  (app.was.slots[id] ?? []).some((p) => !isGap(p) && !slot(app, id).includes(p));

/** Someone who had a place when the step started has none now. */
const benched = (app: TutorialApp) =>
  Object.values(app.was.slots)
    .flat()
    .some((p) => !isGap(p) && !app.store.placedIds().has(p));

/** On a phone the numbers and buttons are in the sheet under the pitch, for the position tapped. */
const openOnPhone = (id: string) => `.slot[data-drop="${id}"] button.pos-mag`;

export const DEPTH_CHART: TutorialPart = {
  id: 'depth-chart',
  title: 'Depth chart',
  about: 'Read a position, add, drag and bench players, and look ahead to later seasons.',
  screen: 'depth-chart',
  before: (app) => app.setView('pitch'),
  steps: [
    {
      id: 'position',
      route,
      title: 'One position',
      target: ['[data-drop="amr"]'],
      text: [
        'Each {piece} is a position. This one is {slot:amr}, on the right wing.',
        'The starter comes first, then the backup, then the 3rd choice.',
      ],
      on: {
        each: {
          text: [
            'Each {piece} is a player, grouped by position. This is {slot:amr}, on the right wing.',
            'The starter comes first, then the backup, then the 3rd choice.',
          ],
        },
        text: {
          text: [
            'The pitch is split into positions. This one is {slot:amr}, on the right wing.',
            'The starter comes first, then the backup, then the 3rd choice.',
          ],
        },
        phone: {
          text: ['On a phone the pitch shows who starts, with the cover underneath.'],
          task: {
            text: 'Tap the marked position to see all of it.',
            done: (app) => app.shows(`${openOnPhone('amr')}[aria-pressed="true"]`),
            after:
              'It opens under the pitch, with everyone’s numbers and buttons. This one is {slot:amr}, the right wing.',
            then: ['.board-sheet'],
          },
        },
      },
      needs: (app) => slot(app, 'amr')[0] === 'lindh',
    },
    {
      id: 'numbers',
      route,
      title: 'What the numbers mean',
      target: ['.board-sheet [data-drag]', '[data-drop="amr"] [data-drag]'],
      text: [
        'After the name: ability, age, potential if there’s room, and the year the contract ends. Amber means 2 years left, red means it ends this season.',
        'Com is short for Competent: Lindh can play here, but is really a striker.',
      ],
      on: {
        each: {
          text: [
            'Ability is on the {piece}. Then come age, potential if there’s room, and the year the contract ends. Amber means 2 years left, red means it ends this season.',
            'Com is short for Competent: Lindh can play here, but is really a striker.',
          ],
        },
        phone: {
          press: openOnPhone('amr'),
          text: [
            'Ability comes first. Under the name are age, potential and the year the contract ends: amber for 2 years left, red if it ends this season.',
            'Com is short for Competent: Lindh can play here, but is really a striker.',
          ],
        },
      },
      needs: (app) => slot(app, 'amr')[0] === 'lindh',
    },
    {
      id: 'add',
      route,
      title: 'Add a player',
      target: ['.board-sheet .add-here', '[data-drop="dl"] .add-here'],
      text: ['Overbeck is the only player at {slot:dl}, with nobody to cover.'],
      task: {
        text: 'Press + and pick Amankrah from the list.',
        done: (app) => joined(app, 'dl'),
        after: 'That’s {slot:dl} covered.',
        then: ['.board-sheet', '[data-drop="dl"]'],
      },
      on: { phone: { press: openOnPhone('dl') } },
      needs: (app) =>
        slot(app, 'dl').join() === 'overbeck' && !app.store.placedIds().has('amankrah'),
    },
    {
      id: 'take-off',
      route,
      title: 'Take a player off',
      target: ['.board-sheet [data-drag="pennick"]', '[data-drop="dcr"] [data-drag="pennick"]'],
      text: ['The − at the end of a row takes a player off that position. Anyone below moves up.'],
      task: {
        text: 'Press − beside Pennick.',
        done: (app) => left(app, 'dcr'),
        after: 'Off this position, but still in the squad: Pennick is on the bench.',
        then: ['.board-sheet', '[data-drop="dcr"]'],
      },
      on: { phone: { press: openOnPhone('dcr') } },
      needs: (app) => slot(app, 'dcr').join() === 'klisan,marchbank,pennick',
    },
    {
      id: 'drag',
      route,
      title: 'Drag to another position',
      target: ['[data-drop="aml"] [data-drag="valadar"]'],
      to: ['[data-drop="amr"]'],
      text: ['Valadar plays at {slot:aml}, but can play on the right too.'],
      task: {
        text: 'Drag Valadar across to {slot:amr}.',
        other: 'Or select Valadar, choose {slot:amr} under Move and press Also cover.',
        done: (app) => joined(app, 'amr'),
        after: 'Now Valadar has a place on both sides.',
        then: ['[data-drop="amr"]'],
      },
      on: {
        touch: {
          task: {
            text: 'Hold Valadar for a moment, then drag across to {slot:amr}.',
            other: 'Or tap Valadar, choose {slot:amr} under Move and press Also cover.',
            done: (app) => joined(app, 'amr'),
            after: 'Now Valadar has a place on both sides.',
            then: ['[data-drop="amr"]'],
          },
        },
        // A tap on the pitch opens the position here, not the player.
        phone: {
          task: {
            text: 'Hold Valadar for a moment, then drag across to {slot:amr}.',
            other: 'Or tap {slot:amr}, press Add and pick Valadar.',
            done: (app) => joined(app, 'amr'),
            after: 'Now Valadar has a place on both sides.',
            then: ['[data-drop="amr"]'],
          },
        },
      },
      needs: (app) =>
        slot(app, 'aml')[0] === 'valadar' && slot(app, 'amr').join() === 'lindh,bensal',
    },
    {
      id: 'cover',
      route,
      title: 'Cover or move',
      target: ['.cover-mode'],
      text: [
        'With Drag adds cover on, a player you drag keeps the old place and covers the new one too. Turn it off to move players instead.',
        'Holding Alt (Option on a Mac) as you drop does the opposite.',
      ],
      on: {
        touch: {
          text: [
            'This switch is Drag adds cover. While it’s on, a player you drag keeps the old place and covers the new one too. Turn it off to move players instead.',
          ],
        },
      },
    },
    {
      id: 'bench',
      route,
      title: 'Drag to the bench',
      target: ['[data-drop="st"] [data-drag="stapley"]'],
      to: ['.side'],
      text: ['The bench is everyone without a place in this lineup.'],
      task: {
        text: 'Drag Stapley to the panels on the right and let go anywhere on them.',
        other: 'Or press − at the end of the row.',
        done: benched,
        after: 'Stapley is on the bench. You can drag players back from there too.',
        then: ['.side .bench', '[data-drop="st"]'],
      },
      on: {
        narrow: {
          to: undefined,
          task: {
            text: 'Drag Stapley down to the bench. It comes up at the foot of the screen.',
            other: 'Or press − at the end of the row.',
            done: benched,
            after: 'Stapley is on the bench, further down the page. You can drag players back too.',
            then: ['[data-drop="st"]'],
          },
        },
        touch: {
          to: undefined,
          task: {
            text: 'Hold Stapley, then drag down to the bench. It comes up at the foot of the screen.',
            other: 'Or press − at the end of the row.',
            done: benched,
            after: 'Stapley is on the bench, further down the page. You can drag players back too.',
            then: ['[data-drop="st"]'],
          },
        },
        phone: {
          press: openOnPhone('st'),
          target: ['.board-sheet [data-drag="stapley"]'],
          task: {
            text: 'Hold Stapley, then drag down to the bench. It comes up at the foot of the screen.',
            other: 'Or press − at the end of the row.',
            done: benched,
            after: 'Stapley is on the bench, further down the page. You can drag players back too.',
            then: ['.board-sheet'],
          },
        },
      },
      needs: (app) => slot(app, 'st').join() === 'quist,lindh,stapley',
    },
    {
      id: 'undo',
      route,
      title: 'Changed your mind?',
      target: ['.notice .text-btn'],
      text: [
        'After each change, a short note comes up with Undo beside it. It takes back the last change.',
      ],
      task: {
        text: 'Press Undo.',
        done: (app) =>
          !app.store.undo() &&
          JSON.stringify(app.store.plan().slots) !== JSON.stringify(app.was.slots),
        after:
          'Back as it was. Rebuild goes further: it fills this lineup again from the whole squad. You can undo that too.',
        then: ['[aria-label="Rebuild plan"]'],
      },
      // There has to be a change to take back, also when someone starts here.
      before: (app) => {
        if (!app.store.undo()) app.store.move('stapley', 'st', null, 0);
      },
    },
    {
      id: 'open-tiers',
      route,
      title: 'Tiers, and leaving one open',
      target: ['.board-sheet', '[data-drop="dmr"]'],
      text: [
        'Depth, at the top, sets how many tiers every position has, from 2 to 5.',
        'This one has a starter and a 3rd choice, with the backup left open on purpose. To do that, drop a player on a lower tier.',
      ],
      on: {
        phone: { press: openOnPhone('dmr') },
        short: { target: ['.board-sheet .dl-empty', '[data-drop="dmr"] .empty'] },
      },
      needs: (app) => slot(app, 'dmr').join() === 'thornby,,corvo',
    },
    {
      id: 'seasons',
      route,
      title: 'Look ahead',
      target: ['.scrubber'],
      text: [
        'The plan covers this season and the next three. Players count until their contracts end, and everyone gets a year older each season.',
      ],
      task: {
        text: 'Pick 2027/28.',
        done: (app) => app.store.season() !== app.store.baseSeason(),
        after: 'Klisan’s contract is up by then, so {slot:dcr} needs a new starter.',
        then: ['[data-drop="dcr"]'],
      },
      needs: (app) => slot(app, 'dcr')[0] === 'klisan',
    },
    {
      id: 'flags',
      route,
      anySeason: true,
      title: 'Flags',
      target: ['.flag-strip', '.side .panel:has(> .flags)'],
      text: [
        'Flags list what needs attention in the season you’ve picked. Red is critical, such as a position with no cover or no starter, or a contract about to end.',
        'Amber is worth watching, such as a starter aged 33 or older.',
      ],
    },
    {
      id: 'views',
      route,
      anySeason: true,
      title: 'Pitch or List',
      target: ['.view-switch'],
      text: [
        'Both show the same lineup. List draws ability and potential as stars, and has arrows to move players up and down.',
        'That’s the depth chart. This tutorial stays in the Guide if you want it again.',
      ],
    },
  ],
};
