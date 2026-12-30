import { TutorialPart } from '../steps';

const route = '/depth-chart';

export const START: TutorialPart = {
  id: 'start',
  title: 'Start',
  about: 'What Groundsman is for, where things are, and how to get your own squad in.',
  before: (app) => app.setView('pitch'),
  steps: [
    {
      id: 'welcome',
      route,
      title: 'Your squad, planned ahead',
      text: [
        'Groundsman shows who plays where in your Football Manager squad, who covers for them, and where you’ll be short in later seasons.',
        'This club is made up, so try anything you like. None of it is kept.',
      ],
      on: {
        returning: {
          text: [
            'Groundsman shows who plays where in your Football Manager squad, who covers for them, and where you’ll be short in later seasons.',
            'This club is made up, so try anything you like. Your own saves aren’t touched.',
          ],
        },
      },
    },
    {
      id: 'screens',
      route,
      title: 'Where things are',
      target: ['.rail .nav', '.tabbar'],
      text: [
        'Depth chart is your lineup and its cover. Squad lists every player, Season timeline looks ahead, and Shortlist holds the players you want to sign.',
      ],
      on: {
        phone: {
          text: [
            'Depth is your lineup and its cover. Squad lists every player, Timeline looks ahead, and Shortlist holds the players you want to sign.',
            'Data is where your saves and backups are.',
          ],
        },
      },
    },
    {
      id: 'saving',
      route,
      title: 'It saves itself',
      target: ['.autosave'],
      text: [
        'There’s no save button. Every change you make to your own squad is kept in this browser straight away.',
        'Back up to a file now and then, or sign in to use your saves on other devices. Both are under Saves & backup.',
      ],
      on: {
        phone: {
          text: [
            'There’s no save button. Every change you make to your own squad is kept in this browser straight away.',
            'Back up to a file now and then, or sign in to use your saves on other devices. Both are under Data.',
          ],
        },
        unsaved: {
          title: 'Changes aren’t being kept',
          text: [
            'Groundsman normally saves every change by itself, but this browser isn’t storing them right now. They’re lost when you close the tab.',
            'Back up to a file before you go, so you can restore it later.',
          ],
        },
      },
    },
    {
      id: 'help',
      route,
      title: 'If you get stuck',
      target: ['.topbar .help-btn'],
      text: [
        'Help explains the screen you’re on. The Guide has all of it in one place, and this tutorial too.',
      ],
      on: {
        phone: {
          text: [
            'This button explains the screen you’re on. It also has the tutorial, and a link to the full guide.',
          ],
        },
      },
    },
    {
      id: 'own-squad',
      route,
      title: 'Getting your own squad in',
      target: ['.rail .nav a[href="/import"]', '.rail-import'],
      text: [
        'FM24 can save your squad to a file by itself. FM27 and FM26 need a free plugin made by fans. Import from FM shows the steps for each game, and reads the file.',
        'Don’t want a plugin? Choose Start without an export there and type your players in.',
      ],
      choices: [
        { label: 'Go on to the depth chart', part: 'depth-chart' },
        { label: 'Add my own squad', screen: '/import', when: 'new' },
        { label: 'Finish', finish: true, when: 'returning' },
      ],
    },
  ],
};
