import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { byTeam, Player, RuleSet, teamOf } from '../domain/models';
import {
  activeTiers,
  ageAt,
  ContractState,
  contractState,
  isAgeing,
  isLoanedOut,
  goneFrom,
  shortName,
} from '../domain/projection';
import { gapText, RegistrationCheck } from '../domain/registration';
import { GAP, isGap, openText } from '../domain/tiers';
import { HelpButton } from '../help/help-button';
import { PlanStore } from '../state/plan-store';
import { rating } from '../ui/figures';
import { Icon } from '../ui/icon';
import { RegistrationSheet } from './registration-sheet';

/** One player as they stand in one season. */
interface Entry {
  player: Player;
  name: string;
  age: number;
  ageing: boolean;
  ability: string;
  /** Year the contract runs out, as FM records it. */
  year: string;
  contract: ContractState;
}

interface Cell {
  season: number;
  players: Entry[];
  /** The same players by tier, with null for a tier left open, or by someone hidden. */
  tiers: (Entry | null)[];
  /** Players who were here last season and are gone in this one. */
  gone: string[];
  thin: 'empty' | 'no-cover' | null;
}

interface Row {
  id: string;
  label: string;
  /** The current starter, shown under the position on phones. */
  starter: string;
  cells: Cell[];
}

/** One line of a registration check: "Homegrown 3 / 8". */
interface RuleLine {
  label: string;
  value: string;
  bad: boolean;
  /** What it means, in the detail panel: "2 over", "5 places lost". */
  note?: string;
  /** Who counts, in the detail panel. */
  names?: string;
}

const CONTRACT_TEXT: Partial<Record<ContractState, string>> = {
  critical: 'last season of contract',
  warning: '2 years left on contract',
};

@Component({
  selector: 'app-timeline-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, NgTemplateOutlet, RouterLink, HelpButton, RegistrationSheet],
  templateUrl: './timeline-page.html',
  host: { class: 'page' },
})
export class TimelinePage {
  protected readonly store = inject(PlanStore);

  private readonly injector = inject(Injector);
  private readonly detailPanel = viewChild<ElementRef<HTMLElement>>('detailPanel');

  /** The position opened on a phone to show its names. */
  protected readonly open = signal<string | null>(null);

  /** The season whose registration detail is open, by index into seasons(). */
  protected readonly detail = signal<number | null>(null);
  protected readonly rulesOpen = signal(false);

  /** Per season: true when any rule set that's on fails. */
  protected readonly failing = computed(() =>
    this.store.seasons().map((_, i) => this.store.registration().some((r) => !r.seasons[i].ok)),
  );

  /** A row per rule set that's on, with a cell per season. */
  protected readonly ruleRows = computed(() =>
    this.store.registration().map((r) => ({
      rule: r.rule,
      cells: r.seasons.map((check) => ({ check, gap: gapText(check), lines: this.lines(check) })),
    })),
  );

  protected readonly detailChecks = computed(() => {
    const i = this.detail();
    if (i === null) return [];
    return this.store.registration().map((r) => {
      const check = r.seasons[i];
      return { check, gap: gapText(check), lines: this.lines(check, true) };
    });
  });

  protected readonly seasons = computed(() =>
    this.store.seasons().map((season, i) => ({
      season,
      label: this.store.seasonText(season),
      short: this.store.seasonText(season).slice(2),
      now: i === 0,
      /** Positions with one player or none. */
      thin: this.rows().filter((r) => r.cells[i].thin).length,
      /** First-team players in the last season of their contract. */
      final: this.store
        .save()
        .players.filter(
          (p) =>
            teamOf(p) === 'first' &&
            contractState(p, season, this.store.seasonStyle(), this.store.baseSeason()) ===
              'critical',
        ).length,
    })),
  );

  /** Formation positions in reading order (attack to goal, left to right), like the depth chart. */
  protected readonly rows = computed<Row[]>(() =>
    [...this.store.formation().slots]
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map((slot) => {
        const ids = this.store.plan().slots[slot.id] ?? [];
        const cells = this.cells(ids);
        return {
          id: slot.id,
          label: this.store.slotLabel(slot.id),
          starter: cells[0].tiers.length ? (cells[0].tiers[0]?.name ?? openText(0)) : '',
          cells: cells.map((c) => ({
            ...c,
            thin: c.players.length === 0 ? 'empty' : c.players.length === 1 ? 'no-cover' : null,
          })),
        };
      }),
  );

  /** Squad players with no place in this formation's plan, by team, strongest first. */
  protected readonly unplaced = computed(() =>
    byTeam(this.store.bench()).map(({ team, label, players }) => ({
      id: team === 'first' ? 'unplaced' : `unplaced-${team}`,
      team: label,
      cells: this.cells(
        players.map((p) => p.id),
        false,
      ),
    })),
  );

  protected readonly openText = openText;

  protected contractNote(state: ContractState): string | undefined {
    return CONTRACT_TEXT[state];
  }

  /** A check as short lines for the grid, or with notes and names for the detail panel. */
  private lines(c: RegistrationCheck, full = false): RuleLine[] {
    const names = (ps: Player[]) => (full ? ps.map(shortName).join(', ') : undefined);
    const homegrown = c.club.length + c.nation.length;
    const out: RuleLine[] = [
      {
        label: 'Need registering',
        value: `${c.counted.length} / ${c.places}`,
        bad: !c.ok,
        note: full
          ? c.ok
            ? placesFree(c.places - c.counted.length)
            : `${c.over} over`
          : undefined,
      },
    ];
    if (full) {
      out.push({
        label: 'Not homegrown',
        value: `${c.notHomegrown} / ${c.openPlaces}`,
        bad: c.notHomegrown > c.openPlaces,
        note: c.notHomegrown > c.openPlaces ? `${c.notHomegrown - c.openPlaces} over` : undefined,
      });
    }
    if (c.rule.homegrownPlaces > 0) {
      out.push({
        label: 'Homegrown',
        value: `${homegrown} / ${Math.min(c.rule.homegrownPlaces, c.rule.maxSquad)}`,
        bad: !c.ok && c.emptyPlaces > 0,
        note:
          full && c.emptyPlaces > 0
            ? `${c.emptyPlaces} ${c.emptyPlaces === 1 ? 'place' : 'places'} lost`
            : undefined,
        names: names([...c.club, ...c.nation]),
      });
    }
    if (c.rule.clubPlaces > 0) {
      const short = Math.min(c.rule.clubPlaces, c.rule.homegrownPlaces) - c.club.length;
      out.push({
        label: 'Club-trained',
        value: `${c.club.length} / ${Math.min(c.rule.clubPlaces, c.rule.homegrownPlaces)}`,
        bad: !c.ok && short > 0,
        note: full && short > 0 ? `${short} short` : undefined,
        names: names(c.club),
      });
    }
    if (c.rule.freeAge > 0) {
      out.push({
        label: `${c.rule.freeClubOnly ? 'Club-trained, ' : ''}${c.rule.freeAge} or under`,
        value: String(c.free.length),
        bad: false,
        note: full ? 'Free' : undefined,
        names: names(c.free),
      });
    }
    return out;
  }

  protected ruleSummary(rule: RuleSet): string {
    const parts = [`${rule.maxSquad} players`, `${rule.homegrownPlaces} homegrown`];
    if (rule.clubPlaces) parts.push(`${rule.clubPlaces} club-trained`);
    return parts.join(', ');
  }

  /** Opens the detail for a season, or closes it when it's already open. */
  protected showDetail(i: number): void {
    if (this.detail() === i) {
      this.detail.set(null);
      return;
    }
    const wasOpen = this.detail() !== null;
    this.detail.set(i);
    if (wasOpen) return;
    afterNextRender(
      () => {
        const panel = this.detailPanel()?.nativeElement;
        panel?.scrollIntoView({ block: 'nearest' });
        panel?.querySelector<HTMLElement>('h2')?.focus();
      },
      { injector: this.injector },
    );
  }

  protected toggle(id: string): void {
    this.open.update((now) => (now === id ? null : id));
  }

  /** Hidden players leave their tier open; where there are no tiers they're just gone. */
  private cells(ids: string[], tiered = true): Omit<Cell, 'thin'>[] {
    const byId = this.store.byId();
    const style = this.store.seasonStyle();
    const base = this.store.baseSeason();
    const players = ids.map((id) => byId.get(id)).filter((p): p is Player => !!p);
    return this.store.seasons().map((season) => {
      const hidden = (p?: Player) => !!p && this.store.hides(p, season);
      const empties = tiered && players.some(hidden);
      const onLoan = (p?: Player) => !!p && isLoanedOut(p, base, season);
      const shown = empties
        ? ids.filter((id) => !onLoan(byId.get(id))).map((id) => (hidden(byId.get(id)) ? GAP : id))
        : activeTiers(ids, byId, base, season, style);
      const tiers = shown.map((id): Entry | null => {
        if (isGap(id)) return null;
        const p = byId.get(id)!;
        const age = ageAt(p, base, season);
        return {
          player: p,
          name: shortName(p),
          age,
          ageing: !p.target && isAgeing(age),
          ability: rating(p.ability),
          year: p.contractExpires?.slice(0, 4) ?? '–',
          contract: contractState(p, season, style, base),
        };
      });
      return {
        season,
        tiers: tiers.some((e) => e) ? tiers : [],
        players: tiers.filter((e) => e !== null),
        gone:
          season === base
            ? []
            : players.filter((p) => goneFrom(p, season, style, base) && !hidden(p)).map(shortName),
      };
    });
  }
}

function placesFree(n: number): string {
  return n === 0 ? 'Full' : `${n} ${n === 1 ? 'place' : 'places'} free`;
}
