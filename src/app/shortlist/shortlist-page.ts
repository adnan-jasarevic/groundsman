import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  linkedSignal,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { positionsText } from '../domain/manual-edits';
import {
  formatDate,
  otherTeam,
  Player,
  POSITION_LABEL,
  Priority,
  PRIORITY_LABEL,
} from '../domain/models';
import { ageAt, ContractState, contractState, isAgeing, shortName } from '../domain/projection';
import {
  bestFit,
  bestPosition,
  compareTargets,
  firstDirection,
  Fit,
  fitsFor,
  isFiltering,
  matchesFilter,
  NO_FILTER,
  ordinal,
  otherPositions,
  POSITION_GROUPS,
  TargetFilter,
  TargetSort,
  TargetSortKey,
  tierText,
} from '../domain/shortlist';
import { HelpButton } from '../help/help-button';
import { openText } from '../domain/tiers';
import { PlanStore } from '../state/plan-store';
import { readDate } from '../ui/date-field';
import { potentialText, rating } from '../ui/figures';
import { focusNotice } from '../ui/focus-notice';
import { Icon } from '../ui/icon';

/** One row of a position's depth with the target in it. */
interface DepthRow {
  id: string;
  open?: undefined;
  /** "1", "2"; empty for a player pushed out. */
  tier: string;
  name: string;
  /** "U21", or empty for the first team. */
  team: string;
  age: number;
  ageing: boolean;
  ability: string;
  year: string;
  contract: ContractState;
  him: boolean;
  /** "↓ 3rd", "Drops out", or empty. */
  mark: string;
  out: boolean;
}

/** A tier left open above someone in the plan. */
interface OpenRow {
  id: string;
  tier: string;
  open: string;
}

interface FitView {
  id: string;
  label: string;
  tier: string;
  rows: (DepthRow | OpenRow)[];
}

interface TargetView {
  player: Player;
  name: string;
  club: string;
  best: string;
  others: string;
  age: number;
  ability: string;
  potential: string;
  /** Year their contract with their club ends. */
  year: string;
  /** "2nd at DM (L)", or why he fits nowhere. */
  fit: string;
  fits: FitView[];
  /** Positions that don't count here, said plainly. */
  notCounted: string;
  onPlan: boolean;
  priority: Priority | null;
  /** Priority, asking price and wage, only those that are set. */
  terms: { label: string; value: string }[];
  note: string;
}

/** Every order the phone's "Sort by" offers; the table headers reach the same ones. */
const SORT_OPTIONS: { value: string; label: string; sort: TargetSort | null }[] = [
  { value: '', label: 'Order added', sort: null },
  ...(
    [
      ['name', 1, 'Name, A to Z'],
      ['name', -1, 'Name, Z to A'],
      ['position', 1, 'Position, goalkeepers first'],
      ['position', -1, 'Position, forwards first'],
      ['age', -1, 'Age, oldest first'],
      ['age', 1, 'Age, youngest first'],
      ['ability', -1, 'Ability, highest first'],
      ['ability', 1, 'Ability, lowest first'],
      ['potential', -1, 'Potential, highest first'],
      ['potential', 1, 'Potential, lowest first'],
      ['priority', -1, 'Priority, high first'],
      ['priority', 1, 'Priority, low first'],
    ] as [TargetSortKey, 1 | -1, string][]
  ).map(([key, dir, label]) => ({ value: `${key}:${dir}`, label, sort: { key, dir } })),
];

@Component({
  selector: 'app-shortlist-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, HelpButton, NgTemplateOutlet, RouterLink],
  templateUrl: './shortlist-page.html',
  host: { class: 'page' },
})
export class ShortlistPage {
  protected readonly store = inject(PlanStore);
  private readonly injector = inject(Injector);

  protected readonly groups = POSITION_GROUPS;
  protected readonly maxAges = [18, 19, 20, 21, 22, 23, 24, 25, 27, 30, 33];
  protected readonly minStars = [1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
  protected readonly sortOptions = SORT_OPTIONS;
  protected readonly priorityLabel = PRIORITY_LABEL;
  protected readonly rating = rating;

  protected readonly filter = signal<TargetFilter>(NO_FILTER);
  protected readonly sort = signal<TargetSort | null>(null);

  protected readonly targets = computed<TargetView[]>(() => {
    const store = this.store;
    const season = store.season();
    const style = store.seasonStyle();
    const formation = store.formation();
    const placed = store.placedIds();
    return store.shortlist().map((t) => {
      const fits = fitsFor(t, formation, store.plan(), store.byId(), store.baseSeason(), season, style, store.tiers());
      const top = bestFit(fits);
      const best = bestPosition(t);
      const rest = { ...t.positions };
      delete rest[best];
      return {
        player: t,
        name: t.name,
        club: [t.nationality, t.club].filter(Boolean).join(' · '),
        best: POSITION_LABEL[best],
        // Keeps "D (L)" in one piece where the list wraps.
        others: positionsText(rest).replace(/ \(/g, '\u00a0('),
        age: ageAt(t, store.baseSeason(), season),
        ability: rating(t.ability),
        potential: potentialText(t),
        year: t.clubContract?.slice(0, 4) ?? '–',
        fit: top ? fitText(top, store.slotLabel(top.slot.id)) : 'Fits no position here',
        fits: fits.map((f) => this.fitView(f)),
        notCounted: this.notCounted(t),
        onPlan: placed.has(t.id),
        priority: t.priority ?? null,
        terms: termsOf(t),
        note: t.note?.trim() ?? '',
      };
    });
  });

  protected readonly filtering = computed(() => isFiltering(this.filter()));

  /** The targets that pass the filters, sorted; ties keep the order they were added. */
  protected readonly shown = computed(() => {
    const filter = this.filter();
    const sort = this.sort();
    const shown = this.targets().filter((t) => matchesFilter(t.player, t.age, filter));
    return sort ? shown.sort((a, b) => compareTargets(a.player, b.player, sort)) : shown;
  });

  private readonly shownIds = computed(() => new Set(this.shown().map((t) => t.player.id)));

  /** The target open in the detail panel; the first one shown when none was picked. */
  private readonly picked = this.whileShown<string>((id) => id);
  /** The target opened on a phone. */
  protected readonly phoneOpen = this.whileShown<string>((id) => id);
  /** The target being signed, with the contract date being entered. */
  protected readonly signing = this.whileShown<{ id: string; date: string }>((s) => s.id);

  protected readonly selected = computed(() => {
    const shown = this.shown();
    return shown.find((t) => t.player.id === this.picked()) ?? shown[0] ?? null;
  });

  protected readonly countText = computed(() => {
    const all = this.targets().length;
    const count = this.filtering() ? `${this.shown().length} of ${all}` : `${all}`;
    return `${count} ${all === 1 ? 'target' : 'targets'}`;
  });

  protected readonly seasonLabel = computed(() => this.store.seasonText(this.store.season()));

  protected readonly isAgeing = isAgeing;

  protected setSort(key: TargetSortKey): void {
    const now = this.sort();
    const first = firstDirection(key);
    if (now?.key !== key) this.sort.set({ key, dir: first });
    else if (now.dir === first) this.sort.set({ key, dir: -first as 1 | -1 });
    else this.sort.set(null);
  }

  protected ariaSort(key: TargetSortKey): string | null {
    const s = this.sort();
    if (s?.key !== key) return null;
    return s.dir === 1 ? 'ascending' : 'descending';
  }

  protected sortValue(): string {
    const s = this.sort();
    return s ? `${s.key}:${s.dir}` : '';
  }

  protected setSortValue(value: string): void {
    this.sort.set(SORT_OPTIONS.find((o) => o.value === value)?.sort ?? null);
  }

  protected setGroup(group: TargetFilter['group']): void {
    this.filter.update((f) => ({ ...f, group }));
  }

  protected setLimit(limit: 'maxAge' | 'minAbility' | 'minPotential', value: string): void {
    this.filter.update((f) => ({ ...f, [limit]: value ? Number(value) : null }));
  }

  /** The button that was pressed goes away, so focus moves to the filters. */
  protected clearFilters(): void {
    this.filter.set(NO_FILTER);
    afterNextRender(
      () => document.querySelector<HTMLInputElement>('.sl-filters input:checked')?.focus(),
      { injector: this.injector },
    );
  }

  protected pick(id: string): void {
    this.picked.set(id);
    this.signing.set(null);
  }

  protected togglePhone(id: string): void {
    this.phoneOpen.update((now) => (now === id ? null : id));
    this.pick(id);
  }

  protected startSigning(id: string): void {
    this.picked.set(id);
    this.signing.set({ id, date: this.defaultContract() });
    this.focusShown('.sl-sign input');
  }

  /** The form goes away, so focus moves back to the button that opened it. */
  protected cancelSigning(): void {
    this.signing.set(null);
    this.focusShown('.sl-ph .sl-act .primary', { preventScroll: true });
  }

  /** The details are in both the side panel and the phone card; only one of them is on screen. */
  private focusShown(selector: string, options?: FocusOptions): void {
    afterNextRender(
      () =>
        [...document.querySelectorAll<HTMLElement>(selector)]
          .find((el) => el.offsetParent)
          ?.focus(options),
      { injector: this.injector },
    );
  }

  /** The button that was pressed went with its target, its form or what it undid. */
  protected toNotice(): void {
    focusNotice(this.injector);
  }

  protected setSignDate(event: Event): void {
    const date = readDate(event.target as HTMLInputElement);
    if (date !== null) this.signing.update((s) => (s ? { ...s, date } : s));
  }

  protected confirmSigning(event: Event): void {
    const s = this.signing();
    // Clearing a half-typed date part by part doesn't always send an input event, so read the box itself.
    const date = readDate((event.target as HTMLFormElement).querySelector('input')!);
    if (!s || date === null) return;
    this.store.signTarget(s.id, date || null);
    this.signing.set(null);
    this.picked.set(null);
    this.toNotice();
  }

  protected val(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected clubContractText(t: Player): string {
    return t.clubContract ? `Contract with their club ends ${formatDate(t.clubContract)}` : '';
  }

  /** State about one target, dropped once that target is no longer shown. */
  private whileShown<T>(idOf: (value: T) => string) {
    return linkedSignal<Set<string>, T | null>({
      source: () => this.shownIds(),
      computation: (ids, previous) => {
        const value = previous?.value ?? null;
        return value !== null && ids.has(idOf(value)) ? value : null;
      },
    });
  }

  /** Four seasons from the one shown, ending as the league's contracts do. */
  private defaultContract(): string {
    const season = this.store.season();
    return this.store.seasonStyle() === 'split' ? `${season + 4}-06-30` : `${season + 3}-11-30`;
  }

  private fitView(fit: Fit): FitView {
    const season = this.store.season();
    const style = this.store.seasonStyle();
    return {
      id: fit.slot.id,
      label: this.store.slotLabel(fit.slot.id),
      tier: tierText(fit.tier),
      rows: fit.entries.flatMap((e, i) => {
        const p = e.player;
        const age = ageAt(p, this.store.baseSeason(), season);
        const out = e.shift === 'out';
        const above = i ? fit.entries[i - 1].tier + 1 : 0;
        const open = Array.from({ length: out ? 0 : e.tier - above }, (_, k): OpenRow => ({
          id: `open-${above + k}`,
          tier: String(above + k + 1),
          open: openText(above + k),
        }));
        const row: DepthRow = {
          id: p.id,
          tier: out ? '' : String(e.tier + 1),
          name: shortName(p),
          team: otherTeam(p),
          age,
          ageing: !e.him && isAgeing(age),
          ability: rating(p.ability),
          year: e.him
            ? (p.clubContract?.slice(0, 4) ?? '–')
            : (p.contractExpires?.slice(0, 4) ?? '–'),
          contract: e.him ? 'ok' : contractState(p, season, style, this.store.baseSeason()),
          him: e.him,
          mark: e.him
            ? 'Him'
            : out
              ? 'Drops out'
              : e.shift === 'down'
                ? `↓ ${ordinal(e.tier + 1)}`
                : '',
          out,
        };
        return [...open, row];
      }),
    };
  }

  private notCounted(t: Player): string {
    const formation = this.store.formation();
    const used = new Set(formation.slots.map((s) => s.position));
    const others = otherPositions(t, formation);
    const unused = others.filter((c) => !used.has(c)).map((c) => POSITION_LABEL[c]);
    const weak = others.filter((c) => used.has(c)).map((c) => POSITION_LABEL[c]);
    const parts: string[] = [];
    if (unused.length)
      parts.push(
        `${list(unused)} ${unused.length === 1 ? 'isn’t' : 'aren’t'} in ${formation.name}`,
      );
    if (weak.length) parts.push(`he plays ${list(weak)} below Accomplished`);
    if (!parts.length) return '';
    const text = parts.join(', and ');
    return `Not counted: ${text}.`;
  }
}

function list(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

function fitText(fit: Fit, slot: string): string {
  return fit.tier === 0 ? `Starts at ${slot}` : `${ordinal(fit.tier + 1)} at ${slot}`;
}

function termsOf(t: Player): TargetView['terms'] {
  return [
    { label: 'Priority', value: t.priority ? PRIORITY_LABEL[t.priority] : '' },
    { label: 'Asking price', value: t.askingPrice?.trim() ?? '' },
    { label: 'Wage', value: t.wage?.trim() ?? '' },
  ].filter((term) => term.value);
}
