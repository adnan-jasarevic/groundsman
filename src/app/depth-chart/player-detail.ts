import { ChangeDetectionStrategy, Component, computed, DOCUMENT, effect, inject, signal, untracked } from '@angular/core';
import {
  Familiarity,
  FAMILIARITY_LABEL,
  formatDate,
  formatStars,
  otherTeam,
  POSITION_LABEL,
  PositionCode,
  TRANSFER_STATUS_LABEL,
  TransferStatus,
} from '../domain/models';
import { ageAt, isAgeing, seasonsLeft } from '../domain/projection';
import { PlanStore, tierName } from '../state/plan-store';
import { FamiliarityMeter } from '../ui/familiarity';
import { Icon } from '../ui/icon';
import { AbilityBar } from '../ui/figures';

@Component({
  selector: 'app-player-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AbilityBar, FamiliarityMeter, Icon],
  template: `
    @if (store.selected(); as p) {
      <section class="detail" aria-labelledby="detail-name">
        <header class="detail-head">
          <div>
            <h2 id="detail-name" tabindex="-1">{{ p.name }}</h2>
            <p class="muted">{{ p.nationality }} · {{ p.target ? 'Shortlist target' : store.save().club }}{{ otherTeam(p) && ' · ' + otherTeam(p) }}</p>
          </div>
          <div class="detail-actions">
            @if (!p.target) {
              <button type="button" class="btn" (click)="store.edit(p.id)"><app-icon name="pencil" [size]="15" />Edit</button>
            }
            <button type="button" class="icon-btn" (click)="close(p.id)" aria-label="Close player details">
              <app-icon name="close" [size]="18" />
            </button>
          </div>
        </header>

        <dl class="facts">
          <div>
            <dt>Age in {{ seasonText() }}</dt>
            <dd class="num">{{ age() }} @if (ageing()) { <span class="tag warn">Ageing</span> }</dd>
          </div>
          <div>
            <dt>Ability · potential</dt>
            <dd class="figs"><span class="num">{{ stars(p.ability) }}</span><span class="num muted"> → {{ stars(p.potential, p.potentialMax) }}</span>
              <app-ability-bar [ability]="p.ability" [potential]="p.potential" [potentialMax]="p.potentialMax" /></dd>
          </div>
          <div class="wide">
            <dt>Contract</dt>
            <dd>
              @if (p.target) {
                Not at the club. Contract would be agreed on signing.
              } @else {
                <span class="contract-line" [attr.data-state]="contract()">{{ contractText() }}</span>
              }
            </dd>
          </div>
          @if (transferText(); as t) {
            <div class="wide">
              <dt>Transfer status</dt>
              <dd><span class="tag transfer" [attr.data-status]="p.transferStatus">{{ t.label }}</span> {{ t.note }}</dd>
            </div>
          }
        </dl>

        <h3>Positions</h3>
        <ul class="positions">
          @for (pos of positions(); track pos.code) {
            <li><span>{{ pos.label }}</span><app-familiarity [level]="pos.level" /><span class="muted">{{ pos.text }}</span></li>
          }
        </ul>

        <h3>In this plan</h3>
        @if (places().length) {
          <ul class="places">
            @for (pl of places(); track pl.slotId) {
              <li>
                <span>{{ store.slotLabel(pl.slotId) }}, {{ tierLower(pl.tier) }}</span>
                <button type="button" class="text-btn" (click)="takeOff(p.id, pl.slotId)">
                  {{ p.target ? 'Take off' : 'Bench' }}
                </button>
              </li>
            }
          </ul>
        } @else {
          <p class="muted">{{ p.target ? 'Not placed yet.' : 'On the bench.' }}</p>
        }

        <form class="move" (submit)="$event.preventDefault(); moveTo()">
          <h3>Move</h3>
          <div class="move-row">
            <label class="field">
              <span>Position</span>
              <select (change)="moveSlot.set(sel($event))">
                @for (s of store.formation().slots; track s.id) {
                  <option [value]="s.id" [selected]="s.id === moveSlot()">{{ store.slotLabel(s.id) }}</option>
                }
              </select>
            </label>
            <label class="field">
              <span>Tier</span>
              <select (change)="moveTier.set(+sel($event))">
                @for (t of tierOptions(); track t) { <option [value]="t" [selected]="t === moveTier()">{{ tier(t) }}</option> }
              </select>
            </label>
          </div>
          <div class="move-row">
            <button type="submit" class="btn primary"><app-icon name="arrow" />Move here</button>
            @if (!p.target) {
              <button type="button" class="btn" (click)="cover(p.id)">Also cover</button>
            }
          </div>
        </form>
      </section>
    }
  `,
})
export class PlayerDetail {
  protected readonly store = inject(PlanStore);
  private readonly doc = inject(DOCUMENT);
  protected readonly moveSlot = signal('st');
  protected readonly moveTier = signal(0);

  constructor() {
    // Preselect the move target: the player's current place, else his best position.
    effect(() => {
      const p = this.store.selected();
      if (!p) return;
      // Another formation or depth can take away the position or tier that was picked.
      const slots = this.store.formation().slots;
      this.store.tiers();
      const place = untracked(() => this.store.slotsOf(p.id))[0];
      const best = [...slots].sort(
        (a, b) => (p.positions[b.position] ?? 0) - (p.positions[a.position] ?? 0),
      )[0];
      this.moveSlot.set(place?.slotId ?? best.id);
      this.moveTier.set(place?.tier ?? 0);
    });
  }

  protected readonly seasonText = computed(() => this.store.seasonText(this.store.season()));
  protected readonly stars = formatStars;
  protected readonly otherTeam = otherTeam;
  protected readonly age = computed(() => {
    const p = this.store.selected();
    return p ? ageAt(p, this.store.baseSeason(), this.store.season()) : 0;
  });
  protected readonly ageing = computed(() => isAgeing(this.age()));
  protected readonly contract = computed(() => {
    const p = this.store.selected();
    return p ? this.store.contractOf(p) : 'ok';
  });
  protected readonly contractText = computed(() => {
    const p = this.store.selected();
    if (!p?.contractExpires) return 'No contract date recorded.';
    const left = seasonsLeft(p, this.store.season(), this.store.seasonStyle())!;
    const date = formatDate(p.contractExpires);
    if (left <= 0) return `Ended ${date}. No longer at the club.`;
    if (this.contract() === 'left') return `Ran until ${date}. Gone after ${this.baseText()}.`;
    return `Until ${date} · ${left === 1 ? 'ends this season' : `${left} years left`}`;
  });

  private readonly baseText = computed(() => this.store.seasonText(this.store.baseSeason()));

  /** The status badge and what it means for the plan, as seen from the selected season. */
  protected readonly transferText = computed(() => {
    const p = this.store.selected();
    if (!p?.transferStatus || p.target) return null;
    const base = this.store.baseSeason();
    const now = this.store.season() === base;
    const next = this.store.seasonText(base + 1);
    const notes: Record<TransferStatus, string> = {
      'transfer-listed': now ? `Counted as gone from ${next}.` : `Gone after ${this.baseText()}.`,
      leaving: now ? `Agreed to leave. Counted as gone from ${next}.` : `Left after ${this.baseText()}.`,
      'loaned-out': now ? `Away this season, not counted as cover. Back in ${next}.` : `Back from loan after ${this.baseText()}.`,
      'loan-listed': now ? 'May go out on loan this season.' : `Was loan listed in ${this.baseText()}.`,
      'new-signing': now ? 'Joined this season.' : `Joined in ${this.baseText()}.`,
    };
    return { label: TRANSFER_STATUS_LABEL[p.transferStatus], note: notes[p.transferStatus] };
  });

  protected readonly positions = computed(() => {
    const p = this.store.selected();
    if (!p) return [];
    return (Object.entries(p.positions) as [PositionCode, Familiarity][])
      .sort((a, b) => b[1] - a[1])
      .map(([code, level]) => ({ code, level, label: POSITION_LABEL[code], text: FAMILIARITY_LABEL[level] }));
  });

  protected readonly places = computed(() => {
    const p = this.store.selected();
    this.store.plan();
    return p ? this.store.slotsOf(p.id) : [];
  });

  /** A lineup arranged at a greater depth keeps its extra tiers. */
  protected readonly tierOptions = computed(() => {
    const filled = this.store.plan().slots[this.moveSlot()]?.length ?? 0;
    return Array.from({ length: Math.max(this.store.tiers(), filled) }, (_, i) => i);
  });

  protected tierLower = tierName;

  protected tier(t: number): string {
    const name = tierName(t);
    return name[0].toUpperCase() + name.slice(1);
  }

  protected sel(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }

  /** Closes the panel and goes back to the player on the page, since the button is gone with it. */
  protected close(id: string): void {
    this.store.selectedId.set(null);
    this.doc.querySelector<HTMLElement>(`[data-drag="${id}"] button`)?.focus({ preventScroll: true });
  }

  /** Takes them off one position. Its button goes too, so focus moves to their name. */
  protected takeOff(id: string, slotId: string): void {
    this.store.move(id, slotId, null, 0);
    this.doc.getElementById('detail-name')?.focus({ preventScroll: true });
  }

  protected moveTo(): void {
    const p = this.store.selected();
    if (!p) return;
    const to = this.moveSlot();
    const places = this.places();
    // Another tier where they already play leaves their other places alone.
    const from = (places.find((pl) => pl.slotId === to) ?? places[0])?.slotId ?? null;
    this.store.move(p.id, from, to, this.moveTier());
    this.showTier();
  }

  protected cover(id: string): void {
    this.store.addCover(id, this.moveSlot(), this.moveTier());
    this.showTier();
  }

  /** Puts Tier on the one they got, which can be an open one above the one picked. */
  private showTier(): void {
    const place = this.places().find((pl) => pl.slotId === this.moveSlot());
    if (place) this.moveTier.set(place.tier);
  }
}
