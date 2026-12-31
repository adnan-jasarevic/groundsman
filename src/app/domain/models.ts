export type PositionCode =
  | 'GK'
  | 'DR'
  | 'DC'
  | 'DL'
  | 'WBR'
  | 'WBL'
  | 'DM'
  | 'MR'
  | 'MC'
  | 'ML'
  | 'AMR'
  | 'AMC'
  | 'AML'
  | 'ST';

export const POSITION_LABEL: Record<PositionCode, string> = {
  GK: 'GK',
  DR: 'D (R)',
  DC: 'D (C)',
  DL: 'D (L)',
  WBR: 'WB (R)',
  WBL: 'WB (L)',
  DM: 'DM',
  MR: 'M (R)',
  MC: 'M (C)',
  ML: 'M (L)',
  AMR: 'AM (R)',
  AMC: 'AM (C)',
  AML: 'AM (L)',
  ST: 'ST (C)',
};

/** FM position familiarity, from Natural (4) down to Unconvincing (1). */
export type Familiarity = 1 | 2 | 3 | 4;

export const FAMILIARITY_LABEL: Record<Familiarity, string> = {
  4: 'Natural',
  3: 'Accomplished',
  2: 'Competent',
  1: 'Unconvincing',
};

export type GameVersion = 'FM24' | 'FM26' | 'FM27';

/**
 * How the save's league counts seasons: 'split' runs over two years (2026/27,
 * most European leagues), 'calendar' runs within one year (2048, e.g. Finland).
 */
export type SeasonStyle = 'split' | 'calendar';

export interface Player {
  id: string;
  name: string;
  /** Name as fans use it on a team sheet, when the surname alone is wrong (e.g. "de Ligt", "Amad"). */
  known?: string;
  /** Age at the start of the save's current season. */
  age: number;
  nationality: string;
  positions: Partial<Record<PositionCode, Familiarity>>;
  /** Scout-style stars, 0.5 to 5 in half steps. */
  ability: number;
  /** Potential stars; the low end when FM shows a range. */
  potential: number;
  /** High end of the potential when FM shows a range such as 2.0-3.0. */
  potentialMax?: number;
  /** ISO date the contract expires, as recorded in FM. Absent for shortlist targets. */
  contractExpires?: string;
  /** FM's squad status (Playing Time), e.g. "Star Player". */
  squadStatus?: string;
  /** FM's Inf column as printed, e.g. "Wnt", "HGN". */
  info?: string;
  /** Transfer or loan status in the save's current season. Absent when none. */
  transferStatus?: TransferStatus;
  /** Where the player counts as homegrown for squad registration. Absent when not, or not known. */
  homegrown?: Homegrown;
  /** True for shortlist targets who are not at the club yet. */
  target?: boolean;
  /** A target's current club. */
  club?: string;
  /**
   * ISO date a target's contract with their current club ends. Kept apart from
   * contractExpires, which is a contract with the user's club and drops players off the plan.
   */
  clubContract?: string;
  /** How much the user wants a target. Absent when not set. */
  priority?: Priority;
  /** What a target would cost, as FM shows it, e.g. "€4.5M" or "€3M - €4.2M". */
  askingPrice?: string;
  /** What a target earns or asks for, as FM shows it, e.g. "€25K p/w". */
  wage?: string;
  /** The user's own note about a target. */
  note?: string;
  /** A target who came from an FM shortlist. Absent for one typed in by hand. */
  imported?: boolean;
  /** The club's other team the player is in. Absent for the first team, and for targets. */
  team?: YouthTeam;
  /** Added by hand, not from an FM export. */
  added?: boolean;
  /**
   * FM's values for the fields the user changed by hand, so a re-import can
   * keep the edit and still show what FM says. Absent when nothing was edited.
   */
  fm?: FmValues;
}

/** A club's teams below the first, oldest first. */
export type YouthTeam = 'b' | 'reserves' | 'u23' | 'u21' | 'u20' | 'u19' | 'u18';

export type Team = 'first' | YouthTeam;

export const TEAM_LABEL: Record<Team, string> = {
  first: 'First team',
  b: 'B team',
  reserves: 'Reserves',
  u23: 'U23',
  u21: 'U21',
  u20: 'U20',
  u19: 'U19',
  u18: 'U18',
};

/** The first team, then the others from the oldest down. */
export const TEAMS = Object.keys(TEAM_LABEL) as Team[];

export function teamOf(player: Player): Team {
  return player.team ?? 'first';
}

/** "U21", or nothing for the first team, which goes without saying. */
export function otherTeam(player: Player): string {
  return player.team ? TEAM_LABEL[player.team] : '';
}

/** Orders players by team, the first team first. */
export function compareTeams(a: Player, b: Player): number {
  return TEAMS.indexOf(teamOf(a)) - TEAMS.indexOf(teamOf(b));
}

export interface TeamGroup {
  team: Team;
  /** Empty when everyone is in the first team, so nothing about teams shows. */
  label: string;
  players: Player[];
}

/** Players by team, the first team on top, in the order they came in. */
export function byTeam(players: Player[]): TeamGroup[] {
  const several = players.some((p) => p.team);
  return TEAMS.map((team) => ({
    team,
    label: several ? TEAM_LABEL[team] : '',
    players: players.filter((p) => teamOf(p) === team),
  })).filter((g) => g.players.length);
}

/** The player in this team. The first team is stored as no team at all, as in every older save. */
export function inTeam(player: Player, team: Team): Player {
  const next = { ...player };
  if (team === 'first') delete next.team;
  else next.team = team;
  return next;
}

/** How much the user wants a shortlist target. */
export type Priority = 'high' | 'medium' | 'low';

export const PRIORITY_LABEL: Record<Priority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

/** Highest first. */
export const PRIORITIES = Object.keys(PRIORITY_LABEL) as Priority[];

/** Player fields that come from FM and can be changed by hand. */
export type FmField =
  | 'name'
  | 'age'
  | 'nationality'
  | 'positions'
  | 'ability'
  | 'potential'
  | 'contractExpires'
  | 'squadStatus'
  | 'transferStatus'
  | 'homegrown';

/** FM's value per edited field. Null means FM had none (no contract date, no status). */
export interface FmValues {
  name?: string;
  age?: number;
  nationality?: string;
  positions?: Partial<Record<PositionCode, Familiarity>>;
  ability?: number;
  potential?: { min: number; max?: number };
  contractExpires?: string | null;
  squadStatus?: string | null;
  transferStatus?: TransferStatus | null;
  homegrown?: Homegrown | null;
}

/**
 * Where a player stands in the transfer market this season. Transfer-listed and
 * leaving players are gone from next season; loaned-out players are away this
 * season only; loan-listed players might go out on loan.
 */
export type TransferStatus =
  'transfer-listed' | 'loan-listed' | 'loaned-out' | 'leaving' | 'new-signing';

export const TRANSFER_STATUS_LABEL: Record<TransferStatus, string> = {
  'transfer-listed': 'Transfer listed',
  'loan-listed': 'Loan listed',
  'loaned-out': 'Loaned out',
  leaving: 'Leaving',
  'new-signing': 'New signing',
};

export const TRANSFER_STATUSES = Object.keys(TRANSFER_STATUS_LABEL) as TransferStatus[];

/**
 * Homegrown status for registration: trained at the club, or elsewhere in the
 * club's nation. Club-trained players count as nation-trained too.
 */
export type Homegrown = 'club' | 'nation';

export const HOMEGROWN_LABEL: Record<Homegrown, string> = {
  club: 'Trained at club',
  nation: 'Trained in nation',
};

export interface FormationSlot {
  id: string;
  position: PositionCode;
  /** Anchor on the pitch in percent, attack towards the top. */
  x: number;
  y: number;
  line: 'attack' | 'midfield' | 'defence' | 'goal';
  /** Custom formations: gap to the nearest card in the same row, in percent of the pitch width. */
  span?: number;
}

export interface Formation {
  id: string;
  name: string;
  slots: FormationSlot[];
  /** Built by the user on the tactics grid. */
  custom?: boolean;
  /** Share of the pitch height each row of cards gets; presets use 0.185. */
  rowShare?: number;
}

/** A formation the user built: its name and the tactics grid cells it uses, e.g. "d-0". */
export interface CustomFormation {
  id: string;
  name: string;
  cells: string[];
}

export interface SaveFile {
  id: string;
  /** The user's name for this save, e.g. "Man Utd 2nd go". Starts as the club name. */
  name: string;
  club: string;
  shortCode: string;
  game: GameVersion;
  seasonStyle: SeasonStyle;
  /** Start year of the current in-game season, e.g. 2026 for 2026/27 or 2048 for 2048. */
  currentSeason: number;
  /** ISO date the squad data reflects. */
  dataAsOf: string;
  /** Where the data comes from, shown under the club name. */
  dataNote: string;
  players: Player[];
  shortlist: Player[];
  /** Built-in sample squad, not the user's own. An import replaces it outright. */
  sample?: boolean;
  /** FM names of players removed by hand. Re-imports leave them out until brought back. */
  removed?: string[];
  /** Registration rule sets checked on the timeline. Absent until the user sets them up. */
  rules?: RuleSet[];
  /** Formations the user built for this save. */
  formations?: CustomFormation[];
}

/**
 * A competition's squad registration rules. Places are split into homegrown
 * places (some of them for club-trained players only) and open places anyone
 * can fill; homegrown places nobody fills are lost, so the squad shrinks.
 */
export interface RuleSet {
  id: string;
  name: string;
  /** The preset it started from, so it can be reset. Absent for the user's own. */
  preset?: string;
  on: boolean;
  /** Most players who need registering. */
  maxSquad: number;
  /** Places only homegrown players can fill. */
  homegrownPlaces: number;
  /** Of the homegrown places, how many only club-trained players can fill. */
  clubPlaces: number;
  /** Players this age or younger at the start of the season don't need registering. */
  freeAge: number;
  /** True when only club-trained young players are free (UEFA's List B). */
  freeClubOnly: boolean;
}

export interface DepthPlan {
  formationId: string;
  tiers: number;
  /** Player ids per formation slot by tier; index 0 is the starter. See tiers.ts for open tiers. */
  slots: Record<string, string[]>;
}

export function seasonLabel(startYear: number, style: SeasonStyle): string {
  if (style === 'calendar') return String(startYear);
  return `${startYear}/${String((startYear + 1) % 100).padStart(2, '0')}`;
}

// prettier-ignore
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "30 Nov 2048" (short) or "30 November 2048" (long) from an ISO date. */
export function formatDate(iso: string, month: 'short' | 'long' = 'short'): string {
  const [y, m, d] = iso.split('-').map(Number);
  const name = MONTHS[m - 1];
  return `${d} ${month === 'short' ? name.slice(0, 3) : name} ${y}`;
}

/** "Nov 48" for tight spaces. */
export function formatMonthYear(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return `${MONTHS[m - 1].slice(0, 3)} ${String(y % 100).padStart(2, '0')}`;
}

/**
 * Puts a player with no rating after one who has it, whichever way a list is
 * sorted. 0 when both or neither have one, so the ratings themselves decide.
 */
export function unratedLast(a: Player, b: Player, key: 'ability' | 'potential'): number {
  const rated = (p: Player) => p[key] > 0 || (key === 'potential' && (p.potentialMax ?? 0) > 0);
  return Number(rated(b)) - Number(rated(a));
}

/** Stars as FM prints them: "4.0", or "2.0–3.0" for a range. */
export function formatStars(min: number, max?: number): string {
  if (!min && !max) return '–';
  return max !== undefined && max !== min ? `${min.toFixed(1)}–${max.toFixed(1)}` : min.toFixed(1);
}
