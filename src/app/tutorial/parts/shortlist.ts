import { TutorialApp, TutorialPart, TutorialTask } from '../steps';

const route = '/shortlist';

const wanted = (app: TutorialApp, id: string) => app.store.shortlist().some((t) => t.id === id);
const tried = (app: TutorialApp) => app.store.plan().slots['dl']?.includes('montalvo') ?? false;

const signed: TutorialTask = {
  text: 'Press Signed, check the date and press Sign.',
  done: (app) => !wanted(app, 'montalvo'),
  after: 'Montalvo is in your squad now, and stays there when you import again.',
  then: ['.sl-notice .said'],
};

/** Where the bench and shortlist aren't beside the pitch, + is the way in. */
const withPlus: TutorialTask = {
  text: 'Press + and pick Montalvo from the list.',
  done: tried,
  after: 'Montalvo is in the lineup as a target. The − takes them off again.',
  then: ['.board-sheet', '[data-drop="dl"]'],
};

export const SHORTLIST: TutorialPart = {
  id: 'shortlist',
  title: 'Shortlist',
  about: 'Keep the players you want to sign, and see where they would fit.',
  screen: 'shortlist',
  fresh: true,
  before: (app) => app.setView('pitch'),
  steps: [
    {
      id: 'targets',
      route,
      title: 'Players you want',
      target: ['.sl-t tbody', '.sl-cards li:first-child'],
      text: [
        'The shortlist keeps the players you want to sign. Best fit is the highest place each of them would get in your lineup.',
      ],
      on: {
        phone: {
          text: [
            'The shortlist keeps the players you want to sign. The last line ends with the highest place each of them would get in your lineup.',
          ],
        },
      },
    },
    {
      id: 'rank',
      route,
      title: 'Where they would fit',
      target: ['.sl-t tbody tr:nth-child(3)', '.sl-cards li:nth-child(3) .sl-card-btn'],
      text: [
        'Targets are placed by ability. Players who are as good or better stay ahead, and the others move down.',
      ],
      task: {
        text: 'Pick Edhult.',
        done: (app) =>
          app.shows('.sl-t tbody tr:nth-child(3).on') ||
          app.shows('.sl-cards li:nth-child(3) .sl-card-body'),
        after: 'Edhult would be 2nd choice at {slot:dcl}, and Brzeg would drop to 3rd.',
        then: ['.sl-panel .sl-fit', '.sl-cards .sl-fit'],
      },
      needs: (app) => app.store.shortlist().length === 3 && wanted(app, 'edhult'),
    },
    {
      id: 'add',
      route,
      title: 'Add a target',
      target: ['.sl-tools .btn.primary'],
      text: [
        'You add targets yourself, or import them from FM. A name, an age and one position are enough.',
        'There’s room for the club, contract, asking price, wage and a note too, if you want them.',
      ],
    },
    {
      id: 'try',
      route: '/depth-chart',
      title: 'Try one in the lineup',
      target: ['.side [data-drag="montalvo"]'],
      to: ['[data-drop="dl"]'],
      text: ['Your targets are on the depth chart too, so you can see how the lineup would look.'],
      task: {
        text: 'Drag Montalvo onto {slot:dl}.',
        other: 'Or press + at {slot:dl} and pick Montalvo from the list.',
        done: tried,
        after: 'Montalvo is in the lineup as a target. The − takes them off again.',
        then: ['[data-drop="dl"]'],
      },
      on: {
        narrow: { target: ['[data-drop="dl"] .add-here'], to: undefined, task: withPlus },
        touch: { target: ['[data-drop="dl"] .add-here'], to: undefined, task: withPlus },
        phone: {
          press: '.slot[data-drop="dl"] button.pos-mag',
          target: ['.board-sheet .add-here'],
          task: withPlus,
        },
      },
      needs: (app) =>
        wanted(app, 'montalvo') && app.store.plan().slots['dl']?.join() === 'overbeck',
    },
    {
      id: 'signed',
      route,
      title: 'When the deal is done',
      target: ['.sl-panel .sl-act .btn.primary', '.sl-cards li:first-child .sl-act .btn.primary'],
      text: [
        'Signed moves a target into your squad, with a new contract. They keep any place you gave them in a lineup.',
      ],
      task: signed,
      on: { phone: { press: '.sl-cards li:first-child .sl-card-btn' } },
      needs: (app) => app.store.shortlist()[0]?.id === 'montalvo',
    },
  ],
};
