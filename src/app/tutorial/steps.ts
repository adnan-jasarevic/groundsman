import type { SaveFile } from '../domain/models';
import type { PlanStore } from '../state/plan-store';
import type { Look, ThemeStore } from '../state/theme';

/** What a step can ask about the app, and set right before it starts. */
export interface TutorialApp {
  store: PlanStore;
  themes: ThemeStore;
  /** How things were when the step started. */
  was: Before;
  /** Something that matches is on screen. */
  shows(selector: string): boolean;
  /** How many of something are on the page. */
  count(selector: string): number;
  /** Shows the depth chart as pitch or list. */
  setView(view: 'pitch' | 'list'): void;
  /** Puts another made-up save beside the sample one, if it isn't there yet. */
  addSave(save: SaveFile): void;
}

export interface Before {
  save: SaveFile;
  formationId: string;
  lineupId: string;
  lineups: number;
  slots: Record<string, string[]>;
  season: number;
  look: Look;
}

/** Something to try out. Next works all the same, for anyone who can't or would rather not. */
export interface TutorialTask {
  text: string;
  /** Another way to do it, for anyone who can't drag. */
  other?: string;
  done(app: TutorialApp): boolean;
  /** Said once it's done. */
  after: string;
  /** What to point at once it's done, if not the same thing. */
  then?: string[];
}

export interface StepWords {
  title: string;
  /**
   * One to three short sentences. In any text, {piece} becomes "shirt" or
   * "magnet" and {slot:dcr} the name the app gives that position.
   */
  text: string[];
  /**
   * What to point at: selectors, of which the first with something on screen
   * is used. Leave it out for a card in the middle.
   */
  target?: string[];
  /** Where to drag to, marked more lightly. */
  to?: string[];
  /** Pressed when the step starts, to open what it points at. */
  press?: string;
  task?: TutorialTask;
}

/**
 * When a step says something else. All that are true apply, in this order:
 * - each: a shirt or magnet for each player
 * - text: Groundsman without shirts
 * - board: one of the boards with magnets
 * - narrow: the side panels are under the pitch
 * - touch: no mouse to hover with, and no Alt to hold
 * - phone: the pitch shows names, and the position tapped opens under it
 * - short: a phone on its side, with room for something small only
 * - unsaved: this browser isn't storing changes
 * - returning: the visitor has a save of their own
 */
export const CONDITIONS = [
  'each',
  'text',
  'board',
  'narrow',
  'touch',
  'phone',
  'short',
  'unsaved',
  'returning',
] as const;
export type Condition = (typeof CONDITIONS)[number];

/** A way on from the last step: another part, or a screen with the tutorial closed. */
export type TutorialChoice = { label: string; when?: 'new' | 'returning' } & (
  { part: string } | { screen: string } | { finish: true }
);

export interface TutorialStep extends StepWords {
  /** Kept in the browser as the place to carry on from, so don't rename it. */
  id: string;
  /** The screen it's on. */
  route: string;
  on?: Partial<Record<Condition, Partial<StepWords>>>;
  /** What has to be true of the sample squad for the words to be right. If not, it starts over. */
  needs?(app: TutorialApp): boolean;
  /** Sets something up, after `needs`. */
  before?(app: TutorialApp): void;
  /** Stays in the season picked on the step before. The others go back to the current one. */
  anySeason?: boolean;
  /**
   * Only to look at: nothing on the screen itself can be pressed. For screens
   * where it would download, restore or delete something.
   */
  look?: boolean;
  /** Leaves the rest of the screen lit, for a step about all of it. */
  lit?: boolean;
  /** On the last step, instead of the next part, their own squad or finishing. */
  choices?: TutorialChoice[];
}

export interface TutorialPart {
  id: string;
  title: string;
  /** For the list in the Guide. */
  about: string;
  /** The help topic whose panel offers this part. */
  screen?: string;
  /** Runs before every step, so it doesn't matter what was done on the one before. */
  before?(app: TutorialApp): void;
  /** Draws the screen again for each step, so a search or an open panel from the last one is gone. */
  fresh?: boolean;
  steps: TutorialStep[];
}

/** A step's words for the way the app looks right now. */
export function wordsFor(
  step: TutorialStep,
  holds: (condition: Condition) => boolean,
  piece: 'shirt' | 'magnet',
  slotLabel: (id: string) => string,
): StepWords {
  const words: StepWords = {
    title: step.title,
    text: step.text,
    target: step.target,
    to: step.to,
    press: step.press,
    task: step.task,
  };
  for (const condition of CONDITIONS) {
    if (step.on?.[condition] && holds(condition)) Object.assign(words, step.on[condition]);
  }
  const fill = (text: string) =>
    text.replaceAll('{piece}', piece).replace(/\{slot:(\w+)\}/g, (_, id: string) => slotLabel(id));
  const { task } = words;
  return {
    ...words,
    text: words.text.map(fill),
    task: task && {
      ...task,
      text: fill(task.text),
      other: task.other && fill(task.other),
      after: fill(task.after),
    },
  };
}
