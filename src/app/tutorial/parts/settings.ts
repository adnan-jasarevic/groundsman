import { THEMES } from '../../state/theme';
import { TutorialApp, TutorialPart, TutorialTask } from '../steps';

const route = '/settings';

/** Has a theme to try out for whoever starts at a step that is about one. */
const tryOne = (app: TutorialApp) => {
  if (app.themes.trying()) return;
  app.themes.tryOut(THEMES.find((t) => t.id !== app.themes.picked())!.id);
};

const change: TutorialTask = {
  text: 'Change this one.',
  done: (app) => JSON.stringify(app.themes.look()) !== JSON.stringify(app.was.look),
  after: 'The small picture shows it right away, and so does the depth chart.',
};

export const SETTINGS: TutorialPart = {
  id: 'settings',
  title: 'Settings',
  about: 'Try the themes and their choices on, and keep the one you like.',
  screen: 'settings',
  steps: [
    {
      id: 'themes',
      route,
      title: 'Four themes',
      target: ['.theme-item:has(input[name="theme"]:not(:checked)) .theme-card'],
      text: ['Themes change how Groundsman looks, never your squad or lineups.'],
      task: {
        text: 'Pick this one, or any other.',
        done: (app) => !!app.themes.trying() && app.themes.theme().id !== app.themes.picked(),
        after: 'You’re only trying it on. The bar at the top is there until you decide.',
        then: ['.try-bar'],
      },
      on: {
        short: { target: ['.theme-item:has(input[name="theme"]:not(:checked)) .theme-pick'] },
      },
      before: (app) => app.themes.goBack(),
    },
    {
      id: 'choices',
      route,
      title: 'Choices of its own',
      target: ['.theme-item:has(input[name="theme"]:checked) .magnet-pick'],
      text: [
        'Under a theme are its own choices. Groundsman has shirts and how the grass is cut.',
        'The other three have magnets, and names written by hand or plain.',
      ],
      task: { ...change, then: ['.theme-item:has(input[name="theme"]:checked) .theme-card'] },
      on: { short: { task: change } },
      before: tryOne,
    },
    {
      id: 'decide',
      route: '/depth-chart',
      lit: true,
      title: 'Keep it or go back',
      target: ['.try-bar'],
      text: [
        'The bar comes along to every screen, so look round first. Use this theme keeps it, and Go back returns to the one you had.',
        'Here it’s only for show: your own theme is back when you leave the tutorial.',
      ],
      task: {
        text: 'Press one of the two.',
        done: (app) => !app.themes.trying(),
        after: 'You can change it again at any time. The gear opens Settings.',
        then: ['.rail-gear'],
      },
      before: tryOne,
    },
  ],
};
