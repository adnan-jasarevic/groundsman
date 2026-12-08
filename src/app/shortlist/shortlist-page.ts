import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { positionsText } from '../domain/manual-edits';
import { formatDate, Player, POSITION_LABEL, PositionCode } from '../domain/models';
import { ageAt, ContractState, contractState, isAgeing, shortName } from '../domain/projection';
import { bestFit, Fit, fitsFor, ordinal, otherPositions, tierText } from '../domain/shortlist';
import { HelpButton } from '../help/help-button';
import { PlanStore } from '../state/plan-store';
import { potentialText, rating } from '../ui/figures';
import { Icon } from '../ui/icon';

/** One row of a position's depth with the target in it. */
interface DepthRow {
  id: string;
  /** "1", "2"; empty for a player pushed out. */
  tier: string;
  name: string;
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

interface FitView {
  id: string;
  label: string;
  tier: string;
  rows: DepthRow[];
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
  /** Year his contract with his club ends. */
  year: string;
  /** "2nd at DM left", or why he fits nowhere. */
  fit: string;
  fits: FitView[];
  /** Positions that don't count here, said plainly. */
  notCounted: string;
  onPlan: boolean;
}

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

  /** The target open in the detail panel; the first one when none was picked. */
  private readonly picked = signal<string | null>(null);
  /** The target opened on a phone. */
  protected readonly phoneOpen = signal<string | null>(null);
  /** The target being signed, with the contract date being entered. */
  protected readonly signing = signal<{ id: string; date: string } | null>(null);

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
        others: positionsText(rest),
        age: ageAt(t, store.baseSeason(), season),
        ability: rating(t.ability),
        potential: potentialText(t),
        year: t.clubContract?.slice(0, 4) ?? '–',
        fit: top ? fitText(top, store.slotLabel(top.slot.id)) : 'Fits no position here',
        fits: fits.map((f) => this.fitView(f)),
        notCounted: this.notCounted(t),
        onPlan: placed.has(t.id),
      };
    });
  });

  protected readonly selected = computed(() => {
    const all = this.targets();
    return all.find((t) => t.player.id === this.picked()) ?? all[0] ?? null;
  });

  protected readonly seasonLabel = computed(() => this.store.seasonText(this.store.season()));

  protected readonly isAgeing = isAgeing;

  protected pick(id: string): void {
    this.picked.set(id);
    this.signing.set(null);
  }

  protected togglePhone(id: string): void {
    this.phoneOpen.update((now) => (now === id ? null : id));
    this.pick(id);
  }

  protected startSigning(id: string): void {
    this.signing.set({ id, date: this.defaultContract() });
    afterNextRender(
      () => document.querySelector<HTMLInputElement>('.sl-sign:not([hidden]) input')?.focus(),
      { injector: this.injector },
    );
  }

  protected setSignDate(date: string): void {
    this.signing.update((s) => (s ? { ...s, date } : s));
  }

  protected confirmSigning(): void {
    const s = this.signing();
    if (!s) return;
    this.store.signTarget(s.id, s.date || null);
    this.signing.set(null);
    this.picked.set(null);
  }

  protected val(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected clubContractText(t: Player): string {
    return t.clubContract ? `Contract with his club ends ${formatDate(t.clubContract)}` : '';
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
      rows: fit.entries.map((e) => {
        const p = e.player;
        const age = ageAt(p, this.store.baseSeason(), season);
        const out = e.shift === 'out';
        return {
          id: p.id,
          tier: out ? '' : String(e.tier + 1),
          name: shortName(p),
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

const POSITION_ORDER: PositionCode[] = [
  'GK',
  'DR',
  'DC',
  'DL',
  'WBR',
  'WBL',
  'DM',
  'MR',
  'MC',
  'ML',
  'AMR',
  'AMC',
  'AML',
  'ST',
];

function bestPosition(p: Player): PositionCode {
  const entries = Object.entries(p.positions) as [PositionCode, number][];
  entries.sort(
    (a, b) => b[1] - a[1] || POSITION_ORDER.indexOf(a[0]) - POSITION_ORDER.indexOf(b[0]),
  );
  return entries[0]?.[0] ?? 'ST';
}
