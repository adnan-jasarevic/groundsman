import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import {
  FAMILIARITY_LABEL,
  Familiarity,
  FormationSlot,
  Player,
  POSITION_LABEL,
  PositionCode,
  TRANSFER_STATUS_LABEL,
} from '../domain/models';
import {
  ageAt,
  contractState,
  familiarityFor,
  Flag,
  isAgeing,
  isLoanedOut,
  seasonsLeft,
  shortName,
} from '../domain/projection';
import { HelpButton } from '../help/help-button';
import { MAX_TIERS, MIN_TIERS, PlanStore, tierName } from '../state/plan-store';
import { Icon, IconName } from '../ui/icon';
import { potentialText, rating } from '../ui/figures';
import { FormationEditor } from '../formations/formation-editor';
import { PlayerChip, STATUS_ICON } from './player-chip';
import { PlayerDetail } from './player-detail';

type DepthView = 'pitch' | 'list';
const VIEW_KEY = 'groundsman.depthView';

const SIDE_SHORT: Record<string, string> = {
  left: 'L',
  'centre-left': 'CL',
  centre: 'C',
  'centre-right': 'CR',
  right: 'R',
};

const BENCH = 'bench';
const SHORTLIST = 'shortlist';

@Component({
  selector: 'app-depth-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CdkDropListGroup,
    CdkDropList,
    CdkDrag,
    PlayerChip,
    PlayerDetail,
    Icon,
    HelpButton,
    FormationEditor,
  ],
  templateUrl: './depth-chart.html',
  host: {
    class: 'page',
    '(window:keydown)': 'altHeld.set($event.altKey)',
    '(window:keyup)': 'altHeld.set($event.altKey)',
  },
})
export class DepthChart {
  protected readonly store = inject(PlanStore);
  protected readonly presets = computed(() => this.store.formations().filter((f) => !f.custom));
  protected readonly customs = computed(() => this.store.formations().filter((f) => f.custom));
  protected readonly tierChoices = Array.from({ length: MAX_TIERS - MIN_TIERS + 1 }, (_, i) => MIN_TIERS + i);
  protected readonly BENCH = BENCH;
  protected readonly SHORTLIST = SHORTLIST;
  protected readonly label = POSITION_LABEL;
  protected readonly short = shortName;
  protected readonly rating = rating;
  protected readonly potentialText = potentialText;

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly views: { id: DepthView; label: string; icon: IconName }[] = [
    { id: 'pitch', label: 'Pitch', icon: 'pitch' },
    { id: 'list', label: 'List', icon: 'list' },
  ];
  /** Pitch or list, remembered in this browser. */
  protected readonly view = signal<DepthView>(readView());

  protected setView(view: DepthView): void {
    this.view.set(view);
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      // Private mode: the choice lasts for this visit.
    }
  }

  /** Moves a player one tier up or down within a position, keeping focus on the button pressed. */
  protected shift(p: Player, slotId: string, index: number, by: -1 | 1): void {
    const button = by < 0 ? '.up' : '.icon-btn:not(.up)';
    this.store.move(p.id, slotId, slotId, index + by);
    afterNextRender(
      () => {
        const row = this.host.nativeElement.querySelector(`[data-row="${slotId}:${p.id}"]`);
        const target = row?.querySelector<HTMLButtonElement>(`${button}:not(:disabled)`) ?? row?.querySelector('.dl-name');
        target?.focus();
      },
      { injector: this.injector },
    );
  }

  /** Transfer status as a tag in the list, while it applies: in the save's current season. */
  protected transferLabel(p: Player): string {
    if (!p.transferStatus || p.target || this.store.season() !== this.store.baseSeason()) return '';
    return TRANSFER_STATUS_LABEL[p.transferStatus];
  }

  protected readonly statusIcon = STATUS_ICON;

  protected isAway(p: Player): boolean {
    return isLoanedOut(p, this.store.baseSeason(), this.store.season());
  }

  protected ageing(p: Player): boolean {
    return isAgeing(this.ageOf(p));
  }

  /** "Acc", "Com", "Unc" or "Awk" when the player isn't a natural in this position. */
  protected famShort(p: Player, position: PositionCode): string {
    const level = familiarityFor(p, position);
    if (level >= 4) return '';
    return level > 0 ? FAMILIARITY_LABEL[level as Familiarity].slice(0, 3) : 'Awk';
  }

  /** Contract status in words for the list: "Ends this season", "2 years left", "Gone". */
  protected contractNote(p: Player): string {
    const left = seasonsLeft(p, this.store.season(), this.store.seasonStyle());
    if (left === undefined) return '';
    if (left <= 0) return 'Gone';
    return left === 1 ? 'Ends this season' : `${left} years left`;
  }

  /** Alt (Option) is down: a drop adds cover instead of moving. */
  protected readonly altHeld = signal(false);
  /** A drag in progress will add cover when dropped on another position. */
  protected readonly copying = computed(
    () => this.store.dragging() && (this.store.coverMode() || this.altHeld()),
  );

  constructor() {
    // The drag preview lives outside this component, so mark the page for its copy badge.
    const root = inject(DOCUMENT).documentElement;
    effect(() => root.classList.toggle('drag-copy', this.copying()));
  }

  /** Bumped on every season change so the mow sweep replays; 0 means never run. */
  protected readonly mowKey = signal(0);

  /** Slots in reading order: attack to goal, left to right. Used by the phone list. */
  protected readonly orderedSlots = computed(() =>
    [...this.store.formation().slots].sort((a, b) => a.y - b.y || a.x - b.x),
  );

  /** Each formation row gets its share of the pitch (~18.5%); keep the deepest card inside it. */
  protected readonly pitchMin = computed(() =>
    Math.round((34 + this.store.tiers() * 28 + 10) / (this.store.formation().rowShare ?? 0.185)),
  );

  /** Edit the current custom formation, or start a new one from the current preset. */
  protected editFormation(): void {
    const f = this.store.formation();
    this.store.editingFormation.set(f.custom ? f.id : 'new');
  }

  /** Players under contract in each position, for every planned season. */
  protected readonly cover = computed(() => {
    const style = this.store.seasonStyle();
    return this.orderedSlots().map((slot) => {
      const players = this.players(slot);
      return {
        id: slot.id,
        label: POSITION_LABEL[slot.position],
        twin: this.twin(slot),
        counts: this.store
          .seasons()
          .map((season) => players.filter((p) => contractState(p, season, style, this.store.baseSeason()) !== 'left').length),
      };
    });
  });

  /** "3 deep · 2 in 28/29": cover now and two seasons on (or the last planned season). */
  protected readonly depth = computed(() => {
    const seasons = this.store.seasons();
    const now = seasons.indexOf(this.store.season());
    const later = Math.min(now + 2, seasons.length - 1);
    const laterText = this.shortSeason(seasons[later]);
    return new Map(
      this.cover().map((row) => [row.id, { now: row.counts[now], later: row.counts[later], laterText }]),
    );
  });

  protected readonly placedTargets = computed(
    () => new Set(this.store.shortlist().filter((t) => this.store.placedIds().has(t.id)).map((t) => t.id)),
  );

  /** Critical and warning counts for the phone flags strip. */
  protected readonly flagCounts = computed(() => {
    const flags = this.store.flags();
    const critical = flags.filter((f) => f.severity === 'critical').length;
    return { critical, warning: flags.length - critical };
  });

  protected flagIcon(f: Flag): IconName {
    if (f.kind === 'leaving') return 'exit';
    if (f.kind === 'loan-listed') return 'loan';
    return f.kind === 'ageing' ? 'hourglass' : f.kind.startsWith('contract') ? 'clock' : 'alert';
  }

  protected players(slot: FormationSlot): Player[] {
    return (this.store.plan().slots[slot.id] ?? [])
      .map((id) => this.store.byId().get(id))
      .filter((p): p is Player => !!p);
  }

  protected empties(slot: FormationSlot): number[] {
    const used = (this.store.plan().slots[slot.id] ?? []).length;
    return Array.from({ length: Math.max(0, this.store.tiers() - used) }, (_, i) => used + i);
  }

  protected tierName = tierName;

  /** "left" / "right" / "centre" for twin positions, shown on the phone list. */
  protected twin(slot: FormationSlot): string {
    const side = this.store.slotLabel(slot.id).slice(POSITION_LABEL[slot.position].length).trim();
    // Custom formations use FM's short side names on the cards: CL, CR.
    return this.store.formation().custom ? (SIDE_SHORT[side] ?? side) : side;
  }

  /** Accomplished or better; otherwise the one position they play best. */
  protected bestPositions(p: Player): string {
    const ranked = (Object.entries(p.positions) as [PositionCode, number][]).sort((a, b) => b[1] - a[1]);
    const good = ranked.filter(([, f]) => f >= 3);
    return (good.length ? good : ranked.slice(0, 1)).map(([c]) => POSITION_LABEL[c]).join(', ');
  }

  protected contractYear(p: Player): string {
    if (!p.contractExpires) return '';
    return this.store.contractOf(p) === 'left' ? 'Left' : p.contractExpires.slice(0, 4);
  }

  protected ageOf(p: Player): number {
    return ageAt(p, this.store.baseSeason(), this.store.season());
  }

  /** Short season names for the cover table: "26/27" or "2048". */
  protected shortSeason(season: number): string {
    const text = this.store.seasonText(season);
    return text.length > 4 ? text.slice(2) : text;
  }

  protected contractStateOf(p: Player): string {
    return this.store.contractOf(p);
  }

  protected setSeason(season: number): void {
    if (season === this.store.season()) return;
    this.store.setSeason(season);
    this.mowKey.update((k) => k + 1);
  }

  protected onSelect(event: Event, kind: 'formation' | 'tiers'): void {
    const value = (event.target as HTMLSelectElement).value;
    if (kind === 'formation') this.store.setFormation(value);
    else this.store.setTiers(Number(value));
  }

  protected acceptTargetsOnly = (drag: CdkDrag<string>) => !!this.store.byId().get(drag.data)?.target;
  protected acceptSquadOnly = (drag: CdkDrag<string>) => !this.store.byId().get(drag.data)?.target;

  protected drop(event: CdkDragDrop<string, string, string>): void {
    const id = event.item.data;
    const from = event.previousContainer.data;
    const to = event.container.data;
    const source = from === BENCH || from === SHORTLIST ? null : from;
    if (to === BENCH || to === SHORTLIST) {
      if (source) this.store.move(id, source, null, 0);
      return;
    }
    if (source === to && event.previousIndex === event.currentIndex) return;
    // Alt (Option on a Mac) or the cover switch copies a placed player instead of moving them.
    const copy = this.store.coverMode() || event.event?.altKey === true;
    this.store.move(id, source, to, event.currentIndex, copy && !!source && source !== to);
  }
}

function readView(): DepthView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'pitch';
  } catch {
    return 'pitch';
  }
}
