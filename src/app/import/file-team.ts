import { Player, SaveFile, Team, TEAM_LABEL, teamOf, TEAMS } from '../domain/models';
import { matchRows } from './match-names';
import { ImportedPlayer } from './parse-squad';

/** Whose players a squad file lists: one team's, or everyone's at the club. */
export type FileTeam = Team | 'club';

/** The team most of the file's players are in already, when the save knows more than half of them. */
export function suggestTeam(rows: ImportedPlayer[], save: SaveFile): Team | undefined {
  const known = [...matchRows(rows, save.players, save.removed ?? [], []).stored.values()];
  if (known.length * 2 <= rows.length) return undefined;
  return TEAMS.find((t) => known.filter((p) => teamOf(p) === t).length * 2 > known.length);
}

export interface TeamGone {
  team: Team;
  /** How many of the team's players the file lacks. */
  gone: number;
  of: number;
}

/** One or two players gone is how a small team changes, not a sign of the wrong file. */
const FEWEST_GONE = 3;

/**
 * The teams the file is said to hold but has less than half of. Players added by
 * hand don't count: they stay whatever the file says.
 */
export function mostlyGone(players: Player[], missing: Player[], file: FileTeam): TeamGone[] {
  return TEAMS.filter((t) => file === 'club' || t === file).flatMap((team) => {
    const count = (list: Player[]) => list.filter((p) => teamOf(p) === team && !p.added).length;
    const [gone, of] = [count(missing), count(players)];
    return gone >= FEWEST_GONE && gone * 2 > of ? [{ team, gone, of }] : [];
  });
}

/** What to check when most of a team would leave, or nothing. */
export function wrongTeamNotice(gone: TeamGone[], file: FileTeam): string {
  if (!gone.length) return '';
  if (file === 'club') {
    const teams = gone.map((g) => TEAM_LABEL[g.team]).join(', ');
    return `Most players of these teams aren’t in this file, so they would leave: ${teams}. If the file holds one team, choose that team.`;
  }
  const [{ gone: n, of }] = gone;
  const who = `${of} ${ofTeam(file)} players`;
  const missing = n === of ? `None of your ${who} are` : `${n} of your ${who} aren’t`;
  return `${missing} in this file, so they would leave. It may be another team’s file: check the team.`;
}

/** "first-team", "U21": the team before "player" or "players". */
export function ofTeam(team: Team): string {
  if (team === 'first') return 'first-team';
  return team === 'reserves' ? 'reserve' : TEAM_LABEL[team];
}

/** "first team", "U21s": the team after "your" or "the". */
export function theTeam(team: Team): string {
  if (team === 'first') return 'first team';
  if (team === 'reserves') return 'reserves';
  return team === 'b' ? TEAM_LABEL.b : `${TEAM_LABEL[team]}s`;
}
