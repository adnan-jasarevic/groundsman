import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import {
  FAMILIARITY_LABEL,
  Familiarity,
  formatDate,
  Player,
  PositionCode,
  TRANSFER_STATUS_LABEL,
  TransferStatus,
} from '../domain/models';
import { ageAt, familiarityFor, isAgeing, isLoanedOut, seasonsLeft, surname } from '../domain/projection';
import { PlanStore, tierName } from '../state/plan-store';
import { potentialText, rating } from '../ui/figures';
import { Icon, IconName } from '../ui/icon';

/** Leaving goes out the door, loans go both ways, a new signing is a plus. */
export const STATUS_ICON: Record<TransferStatus, IconName> = {
  'transfer-listed': 'exit',
  leaving: 'exit',
  'loan-listed': 'loan',
  'loaned-out': 'loan',
  'new-signing': 'plus',
};

/** One tier of a position card: tier, name, age, ability, potential and contract in fixed columns. */
@Component({
  selector: 'app-player-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <button type="button" class="chip" [attr.data-tier]="tierKind()" [class.left]="state() === 'left'" [class.away]="away()"
      [class.target]="player().target" [class.long]="name().length > 12" [class.selected]="store.selectedId() === player().id"
      [attr.aria-pressed]="store.selectedId() === player().id" [attr.aria-label]="aria()"
      (click)="store.selectedId.set(store.selectedId() === player().id ? null : player().id)">
      <span class="t">{{ tier() + 1 }}</span>
      <span class="name" [attr.title]="player().name">
        @if (player().target) { <app-icon name="target" [size]="12" /> }
        <bdi class="nm" [style.--len]="name().length" [style.--part]="part()">{{ name() }}</bdi>
        @if (famShort(); as f) { <small class="fam">{{ f }}</small> }
        @if (transfer(); as t) {
          <span class="ts" [attr.data-status]="player().transferStatus" [attr.title]="t.label"><app-icon [name]="t.icon" [size]="13" /></span>
        }
      </span>
      <span class="age" [class.old]="ageing()">{{ age() }}</span>
      <span class="abl">{{ ability() }}</span>
      <span class="pot" [class.range]="player().potentialMax">{{ potential() }}</span>
      @if (player().target) {
        <span class="contract">Target</span>
      } @else {
        <span class="contract" [attr.data-state]="state()">@if (contractYear(); as y) {<span class="century">{{ y.slice(0, 2) }}</span>{{ y.slice(2) }}} @else {{{ state() === 'left' ? 'Left' : '–' }}}</span>
      }
    </button>
  `,
})
export class PlayerChip {
  protected readonly store = inject(PlanStore);
  readonly player = input.required<Player>();
  readonly tier = input.required<number>();
  readonly position = input.required<PositionCode>();
  readonly slotLabel = input('');

  protected readonly name = computed(() => surname(this.player()));
  /** Letters in the longest part of the name: it only takes a second line at a space or a hyphen. */
  protected readonly part = computed(() =>
    Math.max(...(this.name().match(/[^\s-]+-?/g) ?? ['']).map((part) => part.length)),
  );
  protected readonly state = computed(() => this.store.contractOf(this.player()));
  protected readonly away = computed(() =>
    isLoanedOut(this.player(), this.store.baseSeason(), this.store.season()),
  );
  /** Status mark, shown while it still matters: in the current season, or while away. */
  protected readonly transfer = computed(() => {
    const p = this.player();
    if (!p.transferStatus || p.target || this.store.season() !== this.store.baseSeason()) return null;
    return { label: TRANSFER_STATUS_LABEL[p.transferStatus], icon: STATUS_ICON[p.transferStatus] };
  });
  protected readonly fam = computed(() => familiarityFor(this.player(), this.position()));
  protected readonly age = computed(() =>
    ageAt(this.player(), this.store.baseSeason(), this.store.season()),
  );
  protected readonly ageing = computed(() => !this.player().target && isAgeing(this.age()));
  protected readonly ability = computed(() => rating(this.player().ability));
  protected readonly potential = computed(() => potentialText(this.player()));
  protected readonly tierKind = computed(() =>
    this.tier() === 0 ? 'starter' : this.tier() === 1 ? 'backup' : 'depth',
  );

  /** "Acc", "Com", "Unc" or "Awk" when the player isn't a natural here. */
  protected readonly famShort = computed(() => {
    const level = this.fam();
    if (level >= 4) return '';
    return level > 0 ? FAMILIARITY_LABEL[level as Familiarity].slice(0, 3) : 'Awk';
  });

  /** The year the contract ends; empty once it has ended, or when there is no date. */
  protected readonly contractYear = computed(() =>
    this.state() === 'left' ? '' : (this.player().contractExpires?.slice(0, 4) ?? ''),
  );

  /** The contract itself has run out, rather than the player having been sold before that. */
  private readonly ended = computed(
    () => (seasonsLeft(this.player(), this.store.season(), this.store.seasonStyle()) ?? 1) <= 0,
  );

  protected readonly aria = computed(() => {
    const p = this.player();
    const until = p.contractExpires ? formatDate(p.contractExpires, 'long') : '';
    const contract = p.target
      ? 'shortlist target'
      : !until
        ? 'no contract date'
        : this.state() === 'left'
          ? `${this.ended() ? `contract ended ${until}, ` : ''}no longer at the club`
          : `contract until ${until}${this.state() === 'critical' ? ', ends this season' : this.state() === 'warning' ? ', 2 years left' : ''}`;
    const status =
      p.transferStatus && !p.target ? `, ${TRANSFER_STATUS_LABEL[p.transferStatus].toLowerCase()}` : '';
    const fam = this.fam() >= 4 ? '' : `, ${this.fam() > 0 ? FAMILIARITY_LABEL[this.fam() as Familiarity].toLowerCase() : 'awkward'} here`;
    return `${p.name}, ${this.slotLabel()} ${tierName(this.tier())}, age ${this.age()}, ability ${this.ability()}, potential ${this.potential()}${fam}, ${contract}${status}. Show details`;
  });
}
