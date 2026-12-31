import { Player, RuleSet, SeasonStyle, teamOf } from './models';
import { ageAt, contractState, isLoanedOut } from './projection';

/** Rule sets the app ships. Users can change the numbers and reset them. */
export const PRESETS: readonly RuleSet[] = [
  {
    id: 'premier-league',
    preset: 'premier-league',
    name: 'Premier League',
    on: true,
    maxSquad: 25,
    homegrownPlaces: 8,
    clubPlaces: 0,
    freeAge: 21,
    freeClubOnly: false,
  },
  {
    id: 'uefa',
    preset: 'uefa',
    name: 'UEFA club competitions',
    on: true,
    maxSquad: 25,
    homegrownPlaces: 8,
    clubPlaces: 4,
    freeAge: 21,
    freeClubOnly: true,
  },
];

/** The rule sets a save starts with: the presets, switched off until the user picks. */
export function defaultRules(): RuleSet[] {
  return PRESETS.map((r) => ({ ...r, on: false }));
}

export function presetOf(rule: RuleSet): RuleSet | undefined {
  return PRESETS.find((p) => p.id === rule.preset);
}

/** True when a preset's numbers have been changed. */
export function isEdited(rule: RuleSet): boolean {
  const preset = presetOf(rule);
  if (!preset) return false;
  return (
    preset.maxSquad !== rule.maxSquad ||
    preset.homegrownPlaces !== rule.homegrownPlaces ||
    preset.clubPlaces !== rule.clubPlaces ||
    preset.freeAge !== rule.freeAge ||
    preset.freeClubOnly !== rule.freeClubOnly
  );
}

export interface RegistrationCheck {
  rule: RuleSet;
  season: number;
  /** Players who need registering. */
  counted: Player[];
  /** Young players who don't need registering. */
  free: Player[];
  /** Counted players trained at the club. */
  club: Player[];
  /** Counted players trained in the nation, not at the club. */
  nation: Player[];
  /** Places the squad can actually use: open places plus the homegrown places it fills. */
  places: number;
  /** Homegrown places left empty, which the squad loses. */
  emptyPlaces: number;
  /** Players beyond the places. Zero or less means the squad can be registered. */
  over: number;
  /** Counted players who aren't homegrown. */
  notHomegrown: number;
  /** Places anyone can fill. */
  openPlaces: number;
  ok: boolean;
}

/**
 * Checks a squad against one rule set in a season. Players whose contract has
 * run out by then are gone; everyone else is a year older each season.
 */
export function checkRegistration(
  rule: RuleSet,
  players: Player[],
  baseSeason: number,
  season: number,
  style: SeasonStyle,
): RegistrationCheck {
  // Only the first team is registered, and nobody who is out on loan this season.
  const here = players.filter(
    (p) =>
      !p.target &&
      teamOf(p) === 'first' &&
      contractState(p, season, style, baseSeason) !== 'left' &&
      !isLoanedOut(p, baseSeason, season),
  );
  const free: Player[] = [];
  const counted: Player[] = [];
  for (const p of here) {
    const young = rule.freeAge > 0 && ageAt(p, baseSeason, season) <= rule.freeAge;
    const eligible = !rule.freeClubOnly || p.homegrown === 'club';
    (young && eligible ? free : counted).push(p);
  }
  const club = counted.filter((p) => p.homegrown === 'club');
  const nation = counted.filter((p) => p.homegrown === 'nation');

  const homegrownPlaces = Math.min(rule.homegrownPlaces, rule.maxSquad);
  const clubPlaces = Math.min(rule.clubPlaces, homegrownPlaces);
  const openPlaces = rule.maxSquad - homegrownPlaces;
  // Club-trained players take the club-only places first; anyone homegrown fills the rest.
  const clubUsed = Math.min(club.length, clubPlaces);
  const otherUsed = Math.min(club.length - clubUsed + nation.length, homegrownPlaces - clubPlaces);
  const used = clubUsed + otherUsed;
  const places = openPlaces + used;
  const over = counted.length - places;

  return {
    rule,
    season,
    counted,
    free,
    club,
    nation,
    places,
    emptyPlaces: homegrownPlaces - used,
    over,
    notHomegrown: counted.length - club.length - nation.length,
    openPlaces,
    ok: over <= 0,
  };
}

/** "2 too many not homegrown" or "3 too many players", for a failing check. */
export function gapText(check: RegistrationCheck): string {
  if (check.ok) return '';
  const n = check.over;
  const what =
    check.notHomegrown - check.openPlaces >= n ? 'not homegrown' : n === 1 ? 'player' : 'players';
  return `${n} too many ${what}`;
}
