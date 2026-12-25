import { TutorialPart } from '../steps';
import { DEPTH_CHART } from './depth-chart';
import { FORMATIONS } from './formations';
import { SAVES } from './saves';
import { SETTINGS } from './settings';
import { SHORTLIST } from './shortlist';
import { SQUAD } from './squad';
import { START } from './start';
import { TIMELINE } from './timeline';

/** Every part, in the order the Guide lists them. A part that isn't here doesn't show anywhere. */
export const PARTS: TutorialPart[] = [
  START,
  DEPTH_CHART,
  FORMATIONS,
  SQUAD,
  TIMELINE,
  SHORTLIST,
  SAVES,
  SETTINGS,
];
