import {
  DepthPlan,
  Formation,
  formatDate,
  Player,
  PositionCode,
  SeasonStyle,
} from './models';
import { slotLabel } from './formations';
import { GAP, playersOf, trimTiers, without } from './tiers';

export const AGEING_FROM = 33;

/**
 * Contract state in a season (its start year).
 * - left: the contract ran out in an earlier season, or the player is transfer
 *   listed or leaving and the season is after the save's current one
 * - critical: 1 year or less left (it runs out this season)
 * - warning: 2 years left
 */
export type ContractState = 'ok' | 'warning' | 'critical' | 'left';

/**
 * The last season a contract covers: the season its expiry date falls in.
 * Split seasons turn over at the end of July, so 30 June 2027 is the last day of 2026/27.
 */
export function lastSeason(expires: string, style: SeasonStyle): number {
  const [year, month] = expires.split('-').map(Number);
  return style === 'split' && month <= 7 ? year - 1 : year;
}

/** Seasons left on the contract, counting this one. Undefined without a contract. */
export function seasonsLeft(player: Player, season: number, style: SeasonStyle): number | undefined {
  if (player.contractExpires === undefined) return undefined;
  return lastSeason(player.contractExpires, style) - season + 1;
}

/** Transfer listed or agreed to leave: gone once the save's current season ends. */
export function leavesThisSeason(player: Player): boolean {
  return !player.target && (player.transferStatus === 'transfer-listed' || player.transferStatus === 'leaving');
}

/** Out on loan: away in the save's current season, back the season after. */
export function isLoanedOut(player: Player, baseSeason: number, season: number): boolean {
  return !player.target && player.transferStatus === 'loaned-out' && season === baseSeason;
}

export function contractState(
  player: Player,
  season: number,
  style: SeasonStyle,
  baseSeason: number,
): ContractState {
  if (season > baseSeason && leavesThisSeason(player)) return 'left';
  const left = seasonsLeft(player, season, style);
  if (left === undefined) return 'ok';
  if (left <= 0) return 'left';
  if (left <= 1) return 'critical';
  if (left === 2) return 'warning';
  return 'ok';
}

export function ageAt(player: Player, baseSeason: number, season: number): number {
  return player.age + (season - baseSeason);
}

export function isAgeing(age: number): boolean {
  return age >= AGEING_FROM;
}

export function familiarityFor(player: Player, position: PositionCode) {
  return player.positions[position] ?? 0;
}

/** Best-effort first plan for a formation: unique starters, then cover by familiarity and ability. */
export function autoAssign(formation: Formation, players: Player[], tiers: number): DepthPlan {
  const slots: Record<string, string[]> = {};
  const starters = new Set<string>();
  const coverUse = new Map<string, number>();
  const rank = (pos: PositionCode) => (a: Player, b: Player) =>
    familiarityFor(b, pos) - familiarityFor(a, pos) || b.ability - a.ability;

  for (const slot of formation.slots) {
    const pick = players
      .filter((p) => !starters.has(p.id) && familiarityFor(p, slot.position) >= 3)
      .sort(rank(slot.position))[0];
    slots[slot.id] = pick ? [pick.id] : [];
    if (pick) starters.add(pick.id);
  }

  for (let tier = 1; tier < tiers; tier++) {
    for (const slot of formation.slots) {
      const list = slots[slot.id];
      if (list.length !== tier) continue;
      const pick = players
        .filter(
          (p) =>
            !starters.has(p.id) &&
            !list.includes(p.id) &&
            familiarityFor(p, slot.position) >= 3 &&
            (coverUse.get(p.id) ?? 0) < 2,
        )
        .sort((a, b) => (coverUse.get(a.id) ?? 0) - (coverUse.get(b.id) ?? 0) || rank(slot.position)(a, b))[0];
      if (pick) {
        list.push(pick.id);
        coverUse.set(pick.id, (coverUse.get(pick.id) ?? 0) + 1);
      }
    }
  }

  return { formationId: formation.id, tiers, slots };
}

/** True in the first season the player is no longer at the club. */
export function goneFrom(player: Player, season: number, style: SeasonStyle, baseSeason: number): boolean {
  return (
    contractState(player, season, style, baseSeason) === 'left' &&
    contractState(player, season - 1, style, baseSeason) !== 'left'
  );
}

export type FlagKind =
  | 'empty'
  | 'no-starter'
  | 'no-cover'
  | 'contract-critical'
  | 'contract-warning'
  | 'ageing'
  | 'leaving'
  | 'loan-listed';

export interface Flag {
  kind: FlagKind;
  severity: 'critical' | 'warning';
  text: string;
  slotId?: string;
}

/**
 * A position's tiers in a season, with only the players who can play in it: not
 * gone, and not out on loan. The rest move up as if those were taken off.
 */
export function activeTiers(
  ids: string[],
  byId: Map<string, Player>,
  baseSeason: number,
  season: number,
  style: SeasonStyle,
): string[] {
  return without(ids, (id) => {
    const p = byId.get(id);
    return (
      !p || contractState(p, season, style, baseSeason) === 'left' || isLoanedOut(p, baseSeason, season)
    );
  });
}

export function seasonFlags(
  formation: Formation,
  plan: DepthPlan,
  byId: Map<string, Player>,
  baseSeason: number,
  season: number,
  style: SeasonStyle,
  /** Players not shown this season: their tier is open, and nobody moves up into it. */
  hidden: (player: Player) => boolean = () => false,
): Flag[] {
  const flags: Flag[] = [];
  const counted = new Set<string>();
  const loanListed = new Set<string>();
  const endingDates = new Set<string>();
  let critical = 0;
  let warning = 0;

  for (const slot of formation.slots) {
    const ids = plan.slots[slot.id] ?? [];
    const open = ids.map((id) => {
      const p = byId.get(id);
      return p && hidden(p) ? GAP : id;
    });
    const tiers = trimTiers(activeTiers(open, byId, baseSeason, season, style));
    const active = playersOf(tiers);
    const noStarter = tiers[0] === GAP;
    const label = slotLabel(formation, slot);
    if (noStarter) {
      const first = byId.get(ids[0]);
      const after = first && goneFrom(first, season, style, baseSeason) ? ` after ${surname(first)} leaves` : '';
      flags.push({ kind: 'no-starter', severity: 'critical', text: `${label} has no starter${after}`, slotId: slot.id });
    }
    if (active.length === 0) {
      flags.push({ kind: 'empty', severity: 'critical', text: `${label} has nobody ${ids.length ? 'left ' : ''}to play there`, slotId: slot.id });
    } else if (active.length === 1) {
      // Name the leaver only in the season they go; later seasons just say the cover is missing.
      // An open first tier has already named its own.
      const leaver = ids
        .slice(noStarter ? 1 : 0)
        .map((id) => byId.get(id))
        .find((p) => p && goneFrom(p, season, style, baseSeason));
      // Under an open first tier, the one player left can be the backup.
      const lacks = noStarter ? 'only one player' : 'no backup';
      flags.push({
        kind: 'no-cover',
        severity: 'critical',
        text: leaver ? `${label} has ${lacks} after ${surname(leaver)} leaves` : `${label} has ${lacks}`,
        slotId: slot.id,
      });
    }
    const starter = byId.get(tiers[0]);
    if (starter && !starter.target && isAgeing(ageAt(starter, baseSeason, season))) {
      flags.push({
        kind: 'ageing',
        severity: 'warning',
        text: `${label} starter ${surname(starter)} is ${ageAt(starter, baseSeason, season)}`,
        slotId: slot.id,
      });
    }
    if (season === baseSeason) {
      // Name a leaver the plan relies on: the starter, or cover the position can't lose.
      const leaver = active
        .map((id) => byId.get(id)!)
        .find((p, i) => leavesThisSeason(p) && ((i === 0 && !noStarter) || active.length <= 2));
      if (leaver) {
        flags.push({
          kind: 'leaving',
          severity: 'warning',
          text: `${label} relies on ${surname(leaver)}, who is ${leaver.transferStatus === 'leaving' ? 'leaving' : 'transfer listed'}`,
          slotId: slot.id,
        });
      }
      for (const id of active) {
        const p = byId.get(id)!;
        if (p.transferStatus !== 'loan-listed' || loanListed.has(id)) continue;
        loanListed.add(id);
        flags.push({
          kind: 'loan-listed',
          severity: 'warning',
          text: `${surname(p)} (${label}) is loan listed and may be away`,
          slotId: slot.id,
        });
      }
    }
    for (const id of active) {
      if (counted.has(id)) continue;
      counted.add(id);
      const player = byId.get(id)!;
      const state = contractState(player, season, style, baseSeason);
      if (state === 'critical') {
        critical++;
        endingDates.add(player.contractExpires!);
      }
      if (state === 'warning') warning++;
    }
  }

  if (critical) {
    const when = endingDates.size === 1 ? formatDate([...endingDates][0]) : 'this season';
    flags.push({
      kind: 'contract-critical',
      severity: 'critical',
      text: `${critical} ${critical === 1 ? 'contract ends' : 'contracts end'} ${when}`,
    });
  }
  if (warning)
    flags.push({
      kind: 'contract-warning',
      severity: 'warning',
      text: `${warning} ${warning === 1 ? 'contract has' : 'contracts have'} 2 years left`,
    });
  return flags;
}

/** Words that belong to the surname that follows them, as in "De Luca" or "van der Berg". */
// prettier-ignore
const SURNAME_PARTICLES = new Set([
  'da', 'das', 'de', 'dei', 'del', 'della', 'delle', 'der', 'des', 'di', 'do', 'dos', 'du',
  'den', 'het', 'la', 'le', 'op', 'ten', 'ter', 'van', 'von', 'zu', 'zum', 'zur',
  'al', 'el', 'ben', 'bin', 'ibn',
]);

function nameParts(player: Player): string[] {
  return player.name.trim().split(/\s+/);
}

/** Index of the first word of the surname: the last word plus any particles before it. */
function surnameStart(parts: string[]): number {
  let start = parts.length - 1;
  // The first word is always the first name, even when it looks like a particle.
  while (start > 1 && SURNAME_PARTICLES.has(parts[start - 1].toLowerCase())) start--;
  return start;
}

export function surname(player: Player): string {
  if (player.known) return player.known;
  const parts = nameParts(player);
  return parts.slice(surnameStart(parts)).join(' ');
}

export function shortName(player: Player): string {
  if (player.known) return player.known;
  const parts = nameParts(player);
  if (parts.length < 2) return player.name.trim();
  return `${[...parts[0]][0]}. ${parts.slice(surnameStart(parts)).join(' ')}`;
}
