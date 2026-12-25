import { RuleSet } from '../../domain/models';
import { TutorialApp, TutorialPart, TutorialTask } from '../steps';

const route = '/season-timeline';

/** Stricter than any preset, so that the sample squad breaks it this season. */
const CUP: RuleSet = {
  id: 'own-tutorial',
  name: 'Tutorial Cup',
  on: true,
  maxSquad: 20,
  homegrownPlaces: 6,
  clubPlaces: 0,
  freeAge: 0,
  freeClubOnly: false,
};

const addCup = (app: TutorialApp) => {
  const rules = app.store.rules();
  if (!rules.some((r) => r.id === CUP.id)) app.store.setRules([...rules, CUP]);
};

const openDetail: TutorialTask = {
  text: 'Press the marked box.',
  done: (app) => app.shows('.rg-panel'),
  after: 'Here is each rule, what is wrong, and who counts as homegrown.',
};

export const TIMELINE: TutorialPart = {
  id: 'season-timeline',
  title: 'Season timeline',
  about: 'See who is left in later seasons, and check if the squad can be registered.',
  screen: 'season-timeline',
  fresh: true,
  steps: [
    {
      id: 'read',
      route,
      title: 'Your lineup, season by season',
      target: ['.tl-grid [data-row="dcr"]'],
      text: [
        'Each row is a position and each column a season. A box lists who is still under contract then, in the order of your depth chart.',
        'Out names the players whose contracts have ended, unless Settings hides them.',
      ],
      on: {
        phone: {
          target: ['.tl-ph-row[data-row="dcr"]'],
          text: [
            'Each row is a position, with the number of players still under contract in each season.',
          ],
          task: {
            text: 'Tap {slot:dcr} to see the names.',
            done: (app) => app.shows('#tl-ph-dcr'),
            after: 'Out names the players whose contracts have ended, unless Settings hides them.',
            then: ['#tl-ph-dcr'],
          },
        },
      },
    },
    {
      id: 'thin',
      route,
      title: 'Where it gets thin',
      target: ['.tl-grid [data-row="dcr"] td:nth-of-type(2)', '.tl-ph-row[data-row="dcr"]'],
      text: [
        'A marked box has one player left, or nobody. From 2027/28 Marchbank is alone at {slot:dcr}.',
        'You have until then to find someone, or to renew a contract.',
      ],
    },
    {
      id: 'rules',
      route,
      title: 'Can they be registered?',
      target: ['.rg-none .btn', '.rg-ph .btn'],
      text: [
        'Competitions limit your squad and ask for homegrown players. Pick the rules you play under, and every season is checked.',
      ],
      task: {
        text: 'Press Set up rules, switch on Premier League and press Save rules.',
        done: (app) => app.store.registration().length > 0,
        after: 'Each set of rules has a row now, with every season checked.',
        then: ['.rg-rows', '.rg-ph'],
      },
      needs: (app) => !app.store.registration().length,
    },
    {
      id: 'flagged',
      route,
      title: 'When a season fails',
      target: ['.rg-rows tr:last-child .rg-bad', '.rg-ph div:last-of-type .rg-ph-c.bad'],
      text: [
        'We’ve added a made-up cup with stricter rules. The squad breaks them this season, so the box says by how much and the season gets a flag.',
      ],
      task: { ...openDetail, then: ['.rg-set:last-child', '.rg-panel'] },
      on: {
        phone: {
          text: [
            'We’ve added a made-up cup with stricter rules. The cross means the squad breaks them this season.',
          ],
          task: {
            ...openDetail,
            text: 'Tap the cross.',
            then: ['.rg-set:last-child', '.rg-panel'],
          },
        },
        short: { task: { ...openDetail, then: ['.rg-set:last-child h3'] } },
      },
      before: addCup,
    },
    {
      id: 'homegrown',
      route,
      title: 'Who is homegrown',
      target: ['.rg-rows', '.rg-ph'],
      text: [
        'The check is only right if Groundsman knows who is homegrown. Import FM’s Home-Grown Status column, or set it when you edit a player.',
        'Shortlist targets aren’t counted.',
      ],
      on: { short: { target: ['.rg-rows tr:last-child', '.rg-ph'] } },
      before: addCup,
    },
  ],
};
