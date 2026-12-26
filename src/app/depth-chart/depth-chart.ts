import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  OnDestroy,
  signal,
} from '@angular/core';
import {
  FAMILIARITY_LABEL,
  Familiarity,
  Formation,
  FormationSlot,
  Player,
  POSITION_LABEL,
  PositionCode,
  TRANSFER_STATUS_LABEL,
} from '../domain/models';
import { slotCode } from '../domain/formations';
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
import { RouterLink } from '@angular/router';
import { isGap, openText, playersOf } from '../domain/tiers';
import { HelpButton } from '../help/help-button';
import { getItem, setItem } from '../state/browser-storage';
import { MAX_TIERS, MIN_TIERS, PlanStore, tierName } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { ThemeStore } from '../state/theme';
import { Icon, IconName } from '../ui/icon';
import { potentialText, rating } from '../ui/figures';
import { ReloadNotice } from '../ui/reload-notice';
import { Stars } from '../ui/stars';
import { FormationEditor } from '../formations/formation-editor';
import { AddToPosition } from './add-to-position';
import { BoardLines } from './board-lines';
import { LineupMenu } from './lineup-menu';
import { PlanDrag, PlanDragState, PlanDrop } from './plan-drag';
import { PlayerChip, STATUS_ICON } from './player-chip';
import { PlayerDetail } from './player-detail';

type DepthView = 'pitch' | 'list';
export const VIEW_KEY = 'groundsman.depthView';

/** One row of a card: a player, or an open tier. */
interface TierRow {
  tier: number;
  player: Player | null;
  key: string;
}

const BENCH = 'bench';
const PHONE = '(max-width: 760px)';
export const TIPS_KEY = 'groundsman.depthTips';

@Component({
  selector: 'app-depth-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    PlanDrag,
    BoardLines,
    PlayerChip,
    PlayerDetail,
    Icon,
    HelpButton,
    RouterLink,
    FormationEditor,
    AddToPosition,
    ReloadNotice,
    LineupMenu,
    Stars,
  ],
  templateUrl: './depth-chart.html',
  host: {
    class: 'page',
    '(window:keydown)': 'altHeld.set($event.altKey)',
    '(window:keyup)': 'altHeld.set($event.altKey)',
    // Alt+Tab to another window: the key comes up over there.
    '(window:blur)': 'altHeld.set(false)',
    '(click)': 'tap($event)',
  },
})
export class DepthChart implements OnDestroy {
  protected readonly store = inject(PlanStore);
  protected readonly library = inject(SaveLibrary);
  private readonly themes = inject(ThemeStore);
  /** One magnet or shirt per position, or one per player. */
  protected readonly magnets = this.themes.magnets;
  /** A tactics board rather than grass. */
  protected readonly board = computed(() => this.themes.theme().board);
  protected readonly presets = computed(() => this.store.formations().filter((f) => !f.custom));
  protected readonly customs = computed(() => this.store.formations().filter((f) => f.custom));
  protected readonly tierChoices = Array.from({ length: MAX_TIERS - MIN_TIERS + 1 }, (_, i) => MIN_TIERS + i);
  protected readonly BENCH = BENCH;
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
  protected readonly view = linkedSignal<DepthView>(() => readView());

  protected setView(view: DepthView): void {
    this.view.set(view);
    setItem(VIEW_KEY, view);
  }

  /** Moves a player one tier up or down within a position, keeping focus on the button pressed. */
  protected shift(p: Player, slotId: string, index: number, by: -1 | 1): void {
    const button = by < 0 ? '.up' : '.down';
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

  /** Takes a player off one position, and moves focus to the position's add button since theirs is gone. */
  protected takeOff(p: Player, slotId: string): void {
    this.store.move(p.id, slotId, null, 0);
    // On a phone the position is there twice; the one in the sheet is the one with buttons.
    const add = this.host.nativeElement.querySelectorAll<HTMLElement>(`[data-drop="${slotId}"] .add-here`);
    [...add].at(-1)?.focus();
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
    if (this.store.isLeft(p)) return 'Gone';
    const left = seasonsLeft(p, this.store.season(), this.store.seasonStyle());
    if (left === undefined) return '';
    return left === 1 ? 'Ends this season' : `${left} years left`;
  }

  /** Alt (Option) is down: a drop does the opposite of the Drag adds cover switch. */
  protected readonly altHeld = signal(false);
  /** Without the players hidden in the season shown. */
  protected readonly bench = computed(() => this.store.bench().filter((p) => !this.store.hides(p)));
  /** The drag in progress, kept up to date by the drag directive. */
  protected readonly drag = signal<PlanDragState | null>(null);
  protected readonly dragged = computed(() => this.store.byId().get(this.drag()?.id ?? '') ?? null);
  /** The drag will add cover when dropped on another position: only for a player who has a place. */
  protected readonly copying = computed(
    () => !!this.drag()?.from && this.store.coverMode() !== this.altHeld(),
  );

  constructor() {
    // The dragged copy lives outside this component, so mark the page for its plus badge.
    const root = inject(DOCUMENT).documentElement;
    effect(() => root.classList.toggle('drag-copy', this.copying()));
    const phone = inject(DOCUMENT).defaultView?.matchMedia?.(PHONE);
    if (phone) {
      const update = () => this.phone.set(phone.matches);
      update();
      phone.addEventListener('change', update);
      inject(DestroyRef).onDestroy(() => phone.removeEventListener('change', update));
    }
  }

  /** The browser's Back leaves the page with a sheet open: it shouldn't be open on the way in again. */
  ngOnDestroy(): void {
    this.store.closeAdd();
    this.store.editingFormation.set(null);
  }

  /** Undoes the last change. Its button goes with it, so focus moves to what the notice says now. */
  protected undoLast(event: Event): void {
    const notice = (event.currentTarget as HTMLElement).closest<HTMLElement>('.notice');
    this.store.undo()?.();
    notice?.focus({ preventScroll: true });
  }

  /** On a phone the pitch only shows names, and the sheet under it holds one position in full. */
  protected readonly phone = signal(false);
  /** Beside a board on a wider screen, the seasons and Undo lie in a tray at its foot. */
  protected readonly tray = computed(() => this.board() && !this.phone());
  private readonly sheetId = signal<string | null>(null);
  /** The position in that sheet: the one tapped last, or the first. */
  protected readonly sheetSlot = computed(() => {
    if (!this.phone() || this.view() !== 'pitch') return null;
    const slots = this.orderedSlots();
    return slots.find((slot) => slot.id === this.sheetId()) ?? slots[0];
  });

  /** Tapping anywhere on a position, on a phone, opens it in the sheet. */
  protected tap(event: Event): void {
    if (!this.phone()) return;
    const id = (event.target as Element).closest<HTMLElement>('.slot')?.dataset['drop'];
    if (!id) return;
    this.sheetId.set(id);
    afterNextRender(
      () => this.host.nativeElement.querySelector('.board-sheet')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }),
      { injector: this.injector },
    );
  }

  /** A position as it fits on a magnet or a shirt: "AM" over "L", "D" over "CL". */
  protected boardCode(slot: FormationSlot): { main: string; side: string } {
    return slotCode(this.store.formation(), slot);
  }

  /** An open tier, where the plus beside it already says it can be filled. */
  protected boardOpen(tier: number): string {
    if (tier === 0) return openText(0);
    const text = this.phone() ? 'open' : tierName(tier);
    return this.board() ? text : text[0].toUpperCase() + text.slice(1);
  }

  /** What the lines behind the positions have to be drawn again for. */
  protected readonly boardLayout = computed(() => {
    const { shirts, pitchLettering, cover } = this.themes.look();
    return [this.store.formationId(), this.deepest(), this.board(), this.magnets(), shirts, pitchLettering, cover, this.phone()].join();
  });

  /** The headings are shirts: one per position, or on a phone the starter's. */
  protected readonly underShirts = computed(() => {
    const { shirts } = this.themes.look();
    return !this.board() && (shirts === 'one' || (shirts === 'each' && this.phone()));
  });

  /** Drawn in a keeper's shirt. */
  protected keeps(p: Player): boolean {
    return !!p.positions.GK;
  }

  /** How the depth chart works, shown until the user has read it once. */
  protected readonly tips = linkedSignal(() => readTips());

  protected hideTips(): void {
    this.tips.set(false);
    setItem(TIPS_KEY, 'read');
    // The button is gone with the tips; Help has them too.
    this.host.nativeElement.querySelector<HTMLElement>('.topbar .help-btn')?.focus({ preventScroll: true });
  }

  /** What letting go now would do to the position under the pointer. */
  protected readonly landing = computed(() => {
    const drag = this.drag();
    if (!drag?.over || drag.over.zone === BENCH) return null;
    const { zone, index } = drag.over;
    const current = this.store.plan().slots[zone] ?? [];
    const { ids, pushed } = this.store.placeIn(current, drag.id, index);
    const tier = ids.indexOf(drag.id);
    const stays = drag.from === zone && current.indexOf(drag.id) === tier;
    return { slotId: zone, ids, tier, stays, text: this.landingText(drag, current, ids, stays, pushed) };
  });

  /** "Backup · T. Rahman to the bench" or "Backup · leaves no starter", hung under the card. */
  private landingText(drag: PlanDragState, current: string[], ids: string[], stays: boolean, pushedId?: string): string {
    const tier = ids.indexOf(drag.id);
    if (stays) return `Stays as ${tierName(tier)}`;
    const zone = drag.over!.zone;
    const role = tierName(tier);
    let start = this.copying() && drag.from !== zone ? `Also covers as ${role}` : role[0].toUpperCase() + role.slice(1);
    // Only a tier this drop leaves open, not one that was open already.
    const opened = ids.findIndex((id, i) => isGap(id) && !(i < current.length && isGap(current[i])));
    if (opened >= 0) start += ` · leaves no ${tierName(opened)}`;
    const moved = this.store.hiddenMoves(current, ids);
    if (moved) start += ` · ${moved}`;
    const pushed = pushedId ? this.store.byId().get(pushedId) : undefined;
    if (!pushed) return start;
    const elsewhere = Object.entries(this.store.plan().slots).some(([id, ids]) => id !== zone && ids.includes(pushed.id));
    return `${start} · ${this.store.nameOf(pushed)} ${elsewhere ? 'out of this position' : pushed.target ? 'off the plan' : 'to the bench'}`;
  }

  /** How well the dragged player knows a position: a hint on its card, never a limit. */
  protected fit(slot: FormationSlot): { level: 'good' | 'some' | 'none'; text: string } | null {
    const player = this.dragged();
    if (!player) return null;
    const known = familiarityFor(player, slot.position);
    return {
      level: known >= 3 ? 'good' : known > 0 ? 'some' : 'none',
      text: known > 0 ? FAMILIARITY_LABEL[known as Familiarity] : 'Awkward',
    };
  }

  /** The row a player was picked up from, unless they'll keep that place. */
  protected lifted(slotId: string, playerId: string): boolean {
    const drag = this.drag();
    return drag?.id === playerId && drag.from === slotId && !this.copying() && this.landing()?.slotId !== slotId;
  }

  protected landsHere(slotId: string, playerId: string): boolean {
    return this.drag()?.id === playerId && this.landing()?.slotId === slotId;
  }

  /** Bumped on every season change so the mow sweep replays; 0 means never run. */
  protected readonly mowKey = signal(0);

  /** Slots in reading order: attack to goal, left to right. Used by the phone list. */
  protected readonly orderedSlots = computed(() =>
    [...this.store.formation().slots].sort((a, b) => a.y - b.y || a.x - b.x),
  );

  /** How many tiers the pitch needs room for: a lineup made at a greater depth keeps its extra ones. */
  protected readonly deepest = computed(() =>
    Math.max(this.store.tiers(), ...Object.values(this.store.plan().slots).map((ids) => ids.length)),
  );

  protected readonly closest = computed(() => closestRows(this.store.formation()));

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
        label: this.store.slotLabel(slot.id),
        counts: this.store
          .seasons()
          .map((season) => players.filter((p) => contractState(p, season, style, this.store.baseSeason()) !== 'left').length),
      };
    });
  });

  /** "3 deep · 2 in 28/29": cover now and two seasons on (or the last planned season), without anyone out on loan. */
  protected readonly depth = computed(() => {
    const seasons = this.store.seasons();
    const now = seasons.indexOf(this.store.season());
    const later = Math.min(now + 2, seasons.length - 1);
    const laterText = this.shortSeason(seasons[later]);
    const base = this.store.baseSeason();
    return new Map(
      this.orderedSlots().map((slot) => {
        const deep = (i: number) =>
          this.players(slot).filter(
            (p) =>
              contractState(p, seasons[i], this.store.seasonStyle(), base) !== 'left' &&
              !isLoanedOut(p, base, seasons[i]),
          ).length;
        return [slot.id, { now: deep(now), later: deep(later), laterText }];
      }),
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
    return playersOf(this.store.plan().slots[slot.id] ?? []).map((id) => this.store.byId().get(id)!);
  }

  /** A card's rows, one per tier, open where the player is hidden this season: how it is, or while a drag is over it, how it would look after the drop. */
  protected rows(slot: FormationSlot): TierRow[] {
    const landing = this.landing();
    const ids = landing?.slotId === slot.id ? landing.ids : (this.store.plan().slots[slot.id] ?? []);
    return Array.from({ length: Math.max(this.store.tiers(), ids.length) }, (_, tier) => {
      const known = this.store.byId().get(ids[tier]);
      const player = known && !this.store.hides(known) ? known : null;
      return { tier, player, key: player?.id ?? `open-${tier}` };
    });
  }

  /** Values handed to a template have no type of their own. */
  protected readonly asSlot = (slot: FormationSlot) => slot;
  protected tierName = tierName;

  /** Accomplished or better; otherwise the one position they play best. */
  protected bestPositions(p: Player): string {
    const ranked = (Object.entries(p.positions) as [PositionCode, number][]).sort((a, b) => b[1] - a[1]);
    const good = ranked.filter(([, f]) => f >= 3);
    return (good.length ? good : ranked.slice(0, 1)).map(([c]) => POSITION_LABEL[c]).join(', ');
  }

  protected contractYear(p: Player): string {
    return this.store.isLeft(p) ? 'Left' : (p.contractExpires?.slice(0, 4) ?? '');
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

  protected drop({ id, from, to, index, altKey }: PlanDrop): void {
    if (to === BENCH) {
      if (from) this.store.move(id, from, null, 0);
      return;
    }
    const current = this.store.plan().slots[to] ?? [];
    if (from === to && this.store.placeIn(current, id, index).ids.indexOf(id) === current.indexOf(id)) return;
    // The cover switch copies a placed player instead of moving them; Alt (Option on a Mac) swaps the two.
    const copy = this.store.coverMode() !== altKey;
    this.store.move(id, from, to, index, copy && !!from && from !== to);
  }
}

/** The smallest vertical gap between two cards where one can cover the other, as a share of the pitch. */
export function closestRows({ slots, rowShare = 0.185 }: Formation): number {
  let share = rowShare;
  for (const a of slots) {
    for (const b of slots) {
      // Cards are a little under a quarter of the pitch wide, so any further apart stand side by side.
      if (b.y > a.y && Math.abs(a.x - b.x) < 24) share = Math.min(share, (b.y - a.y) / 100);
    }
  }
  return share;
}

function readTips(): boolean {
  return getItem(TIPS_KEY) !== 'read';
}

function readView(): DepthView {
  return getItem(VIEW_KEY) === 'list' ? 'list' : 'pitch';
}
