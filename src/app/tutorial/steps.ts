import type { PlanStore } from '../state/plan-store';

/** What a step can ask about the app, and set right before it starts. */
export interface TutorialApp {
  store: PlanStore;
  /** The plan and season when the step started. */
  was: { slots: Record<string, string[]>; season: number };
  /** Something that matches is on screen. */
  shows(selector: string): boolean;
  /** Shows the depth chart as pitch or list. */
  setView(view: 'pitch' | 'list'): void;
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
  /** One to three short sentences. {piece} becomes "shirt" or "magnet". */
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
 * - narrow: the side panels are under the pitch
 * - touch: no mouse to hover with, and no Alt to hold
 * - phone: the pitch shows names, and the position tapped opens under it
 * - unsaved: this browser isn't storing changes
 * - returning: the visitor has a save of their own
 */
export const CONDITIONS = [
  'each',
  'text',
  'narrow',
  'touch',
  'phone',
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
  /** On the last step, instead of Next. */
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
  steps: TutorialStep[];
}

/** A step's words for the way the app looks right now. */
export function wordsFor(
  step: TutorialStep,
  holds: (condition: Condition) => boolean,
  piece: 'shirt' | 'magnet',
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
  return { ...words, text: words.text.map((t) => t.replaceAll('{piece}', piece)) };
}
