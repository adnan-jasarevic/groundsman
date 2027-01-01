import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { fieldValue, fmValue, formatValue, sameValue, withValue } from '../domain/manual-edits';
import {
  Familiarity,
  FAMILIARITY_LABEL,
  FmField,
  formatStars,
  Homegrown,
  HOMEGROWN_LABEL,
  inTeam,
  Player,
  POSITION_LABEL,
  PositionCode,
  PRIORITIES,
  Priority,
  PRIORITY_LABEL,
  Team,
  TEAM_LABEL,
  teamOf,
  TEAMS,
  TRANSFER_STATUS_LABEL,
  TRANSFER_STATUSES,
  TransferStatus,
} from '../domain/models';
import { MAX_AGE, MIN_AGE } from '../import/fm-values';
import { PlanStore } from '../state/plan-store';
import { sameData } from '../state/same-data';
import { Icon } from '../ui/icon';
import { DATE_PROBLEM, readDate } from '../ui/date-field';
import { AbilityBar } from '../ui/figures';
import { FamiliarityMeter } from '../ui/familiarity';
import { NgTemplateOutlet } from '@angular/common';

/** FM's position grid, attack at the top, as FM draws it. */
const PITCH_ROWS: (PositionCode | null)[][] = [
  [null, null, 'ST', null, null],
  ['AML', null, 'AMC', null, 'AMR'],
  ['ML', null, 'MC', null, 'MR'],
  ['WBL', null, 'DM', null, 'WBR'],
  ['DL', null, 'DC', null, 'DR'],
  [null, null, 'GK', null, null],
];

const STAR_STEPS = Array.from({ length: 10 }, (_, i) => (i + 1) / 2);

/** Squad statuses as FM names them, offered as suggestions. */
const SQUAD_STATUSES = [
  'Star Player',
  'Important Player',
  'Regular Starter',
  'Squad Player',
  'Impact Sub',
  'Fringe Player',
  'Breakthrough Prospect',
  'Hot Prospect',
  'Decent Young Player',
  'Youngster',
  'Not Needed',
];

type Problem = 'name' | 'age' | 'positions' | 'potential' | 'contract';

/**
 * The sheet for editing a squad player or adding one by hand. One sheet for
 * every screen, opened through PlanStore.edit().
 */
@Component({
  selector: 'app-player-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, AbilityBar, FamiliarityMeter, NgTemplateOutlet],
  templateUrl: './player-editor.html',
})
export class PlayerEditor {
  protected readonly store = inject(PlanStore);
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  protected readonly rows = PITCH_ROWS;
  protected readonly steps = STAR_STEPS;
  protected readonly statuses = SQUAD_STATUSES;
  protected readonly homegrownOptions = Object.entries(HOMEGROWN_LABEL) as [Homegrown, string][];
  protected readonly transferOptions = TRANSFER_STATUSES.map(
    (s) => [s, TRANSFER_STATUS_LABEL[s]] as const,
  );
  protected readonly teamOptions = TEAMS.map((t) => [t, TEAM_LABEL[t]] as const);
  protected readonly priorityOptions = PRIORITIES.map((p) => [p, PRIORITY_LABEL[p]] as const);
  protected readonly label = POSITION_LABEL;
  protected readonly levels = [4, 3, 2, 1] as Familiarity[];
  protected readonly levelName = FAMILIARITY_LABEL;
  protected readonly stars = formatStars;
  protected readonly minAge = MIN_AGE;
  protected readonly maxAge = MAX_AGE;

  /** The player or target as stored before this edit, or null when adding one. */
  protected readonly base = computed(() => {
    const id = this.store.editing();
    if (!id || id === 'new' || id === 'new-target') return null;
    const save = this.store.save();
    return [...save.players, ...save.shortlist].find((p) => p.id === id) ?? null;
  });

  /** Editing or adding a shortlist target rather than a squad player. */
  protected readonly isTarget = computed(
    () => this.store.editing() === 'new-target' || !!this.base()?.target,
  );

  protected readonly name = signal('');
  protected readonly known = signal('');
  protected readonly age = signal('');
  protected readonly nationality = signal('');
  /** The user's own label: FM's exports don't say which team a player is in. */
  protected readonly team = signal<Team>('first');
  protected readonly squadStatus = signal('');
  protected readonly club = signal('');
  protected readonly priority = signal<Priority | ''>('');
  protected readonly askingPrice = signal('');
  protected readonly wage = signal('');
  protected readonly note = signal('');
  protected readonly homegrown = signal<Homegrown | ''>('');
  protected readonly transferStatus = signal<TransferStatus | ''>('');
  protected readonly ability = signal(2);
  protected readonly potential = signal(2);
  protected readonly potentialMax = signal<number | null>(null);
  protected readonly contract = signal('');
  /** The date box holds something that isn't a usable date, so `contract` is behind it. */
  private readonly contractBad = signal(false);
  protected readonly dateProblem = DATE_PROBLEM;
  protected readonly positions = signal<Partial<Record<PositionCode, Familiarity>>>({});
  private readonly boxes = {
    name: this.name,
    known: this.known,
    age: this.age,
    nationality: this.nationality,
    team: this.team,
    squadStatus: this.squadStatus,
    club: this.club,
    priority: this.priority,
    askingPrice: this.askingPrice,
    wage: this.wage,
    note: this.note,
    homegrown: this.homegrown,
    transferStatus: this.transferStatus,
    ability: this.ability,
    potential: this.potential,
    potentialMax: this.potentialMax,
    contract: this.contract,
    positions: this.positions,
  };
  /** The player as the form last took them over. */
  private filledFrom: Player | null = null;
  /** The position whose familiarity is being set. */
  protected readonly current = signal<PositionCode | null>(null);
  /** Problems show once Save has been tried. */
  protected readonly tried = signal(false);
  /** Adding someone new, so the sheet can stay open for the next one. */
  protected readonly adding = computed(() => {
    const id = this.store.editing();
    return id === 'new' || id === 'new-target';
  });
  /** Confirms the last player or target added while the sheet stays open for the next one. */
  protected readonly added = signal('');

  /** The form as a player, for saving and for comparing with FM. */
  protected readonly draft = computed<Player>(() => {
    const base = this.base();
    const player: Player = {
      ...(base ?? { id: newPlayerId(), nationality: '' }),
      name: this.name().trim().replace(/\s+/g, ' '),
      age: Number(this.age()),
      nationality: this.nationality().trim(),
      positions: this.positions(),
      ability: this.ability(),
      potential: this.potential(),
    } as Player;
    const known = this.known().trim();
    if (known) player.known = known;
    else delete player.known;
    const max = this.potentialMax();
    if (max !== null && max > player.potential) player.potentialMax = max;
    else delete player.potentialMax;
    if (this.isTarget()) {
      player.target = true;
      const club = this.club().trim();
      if (club) player.club = club;
      else delete player.club;
      if (this.contract()) player.clubContract = this.contract();
      else delete player.clubContract;
      const priority = this.priority();
      if (priority) player.priority = priority;
      else delete player.priority;
      const askingPrice = this.askingPrice().trim();
      if (askingPrice) player.askingPrice = askingPrice;
      else delete player.askingPrice;
      const wage = this.wage().trim();
      if (wage) player.wage = wage;
      else delete player.wage;
      const note = this.note().trim();
      if (note) player.note = note;
      else delete player.note;
      return player;
    }
    if (this.contract()) player.contractExpires = this.contract();
    else delete player.contractExpires;
    const status = this.squadStatus().trim();
    if (status) player.squadStatus = status;
    else delete player.squadStatus;
    const homegrown = this.homegrown();
    if (homegrown) player.homegrown = homegrown;
    else delete player.homegrown;
    const transfer = this.transferStatus();
    if (transfer) player.transferStatus = transfer;
    else delete player.transferStatus;
    return inTeam(player, this.team());
  });

  protected readonly problems = computed(() => {
    const out = new Set<Problem>();
    const p = this.draft();
    // What an export or a new season left behind is no reason to refuse a change to something else.
    const base = this.base();
    const sameAge = p.age === base?.age;
    const sameStars = p.ability === base?.ability && p.potential === base.potential;
    if (!p.name) out.add('name');
    const ageFits = Number.isInteger(p.age) && p.age >= MIN_AGE && p.age <= MAX_AGE;
    if (this.age().trim() === '' || (!ageFits && !sameAge)) out.add('age');
    if (!Object.keys(p.positions).length) out.add('positions');
    if (p.potential < p.ability && !sameStars) out.add('potential');
    if (this.contractBad()) out.add('contract');
    return out;
  });

  protected readonly title = computed(
    () => this.base()?.name ?? (this.isTarget() ? 'Add a target' : 'Add a player'),
  );

  protected readonly potentialMaxSteps = computed(() =>
    STAR_STEPS.filter((s) => s > this.potential()),
  );

  constructor() {
    // The browser's Back leaves the screen the sheet was opened on.
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((e) => {
        if (e instanceof NavigationStart && this.store.editing() !== null) this.store.closeEditor();
      });
    // Load the form whenever the sheet opens for someone, and open the dialog.
    effect(() => {
      const editing = this.store.editing();
      untracked(() => {
        const dialog = this.dialog().nativeElement;
        if (editing === null) {
          this.added.set('');
          if (dialog.open) dialog.close();
          return;
        }
        this.fill(this.base());
        this.tried.set(false);
        afterNextRender(
          () => {
            if (dialog.open) return;
            dialog.showModal();
            // Straight to typing when adding someone; an edit starts at the top of the sheet.
            if (editing === 'new' || editing === 'new-target') this.focusName();
          },
          { injector: this.injector },
        );
      });
    });
    // Another tab can change the player, or sign the target, while the sheet is open.
    effect(() => {
      const now = this.base();
      untracked(() => {
        const before = this.filledFrom;
        if (!now || !before || before === now || before.id !== now.id) return;
        this.followPlayer(before, now);
        this.filledFrom = now;
      });
    });
  }

  /** What FM says for a field, when the form now differs from it. Null when it doesn't. */
  protected fmSays(field: FmField): string | null {
    const base = this.base();
    if (!base || base.added || base.target) return null;
    const fm = fmValue(base, field);
    return sameValue(field, fieldValue(this.draft(), field), fm) ? null : formatValue(field, fm);
  }

  protected useFm(field: FmField): void {
    const base = this.base();
    if (!base) return;
    this.fill(withValue(this.draft(), field, fmValue(base, field)), field);
  }

  protected toggleSpot(code: PositionCode): void {
    if (!(code in this.positions())) {
      this.positions.update((p) => ({ ...p, [code]: 3 }));
    }
    this.current.set(code);
  }

  protected setLevel(level: Familiarity): void {
    const code = this.current();
    if (code) this.positions.update((p) => ({ ...p, [code]: level }));
  }

  protected removeCurrent(): void {
    const code = this.current();
    if (!code) return;
    this.positions.update((p) => {
      const next = { ...p };
      delete next[code];
      return next;
    });
    this.current.set(null);
  }

  protected spotLabel(code: PositionCode): string {
    const level = this.positions()[code];
    return level
      ? `${POSITION_LABEL[code]}, ${FAMILIARITY_LABEL[level]}`
      : `${POSITION_LABEL[code]}, not played. Add`;
  }

  protected setAbility(value: string): void {
    const ability = Number(value);
    this.ability.set(ability);
    // Potential is never below ability in FM.
    if (this.potential() < ability) this.potential.set(ability);
  }

  protected setPotential(value: string): void {
    this.potential.set(Number(value));
    const max = this.potentialMax();
    if (max !== null && max <= Number(value)) this.potentialMax.set(null);
  }

  protected setPotentialMax(value: string): void {
    this.potentialMax.set(value ? Number(value) : null);
  }

  protected setContract(input: HTMLInputElement): void {
    const date = readDate(input);
    this.contractBad.set(date === null);
    if (date !== null) this.contract.set(date);
  }

  protected setTeam(value: string): void {
    this.team.set((TEAMS as string[]).includes(value) ? (value as Team) : 'first');
  }

  protected setHomegrown(value: string): void {
    this.homegrown.set(value === 'club' || value === 'nation' ? value : '');
  }

  protected setTransferStatus(value: string): void {
    this.transferStatus.set(
      (TRANSFER_STATUSES as string[]).includes(value) ? (value as TransferStatus) : '',
    );
  }

  protected setPriority(value: string): void {
    this.priority.set((PRIORITIES as string[]).includes(value) ? (value as Priority) : '');
  }

  protected val(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value;
  }

  protected submit(): void {
    if (this.check()) this.store.savePlayer(this.draft());
  }

  /** Saves a new player or target and clears the form for the next one. */
  protected submitAndAddAnother(): void {
    this.added.set('');
    if (!this.check()) return;
    const player = this.draft();
    this.store.savePlayer(player, true);
    this.fill(null);
    this.tried.set(false);
    this.added.set(`${player.name} added.`);
    afterNextRender(
      () => {
        const dialog = this.dialog().nativeElement;
        // A half-typed date reads as empty, so the form doesn't know to clear it.
        const contract = dialog.querySelector<HTMLInputElement>('#ef-contract');
        if (contract) contract.value = '';
        this.focusName();
        const body = dialog.querySelector('.editor-body');
        if (body) body.scrollTop = 0;
      },
      { injector: this.injector },
    );
  }

  private focusName(): void {
    this.dialog()
      .nativeElement.querySelector<HTMLElement>('#ef-name')
      ?.focus({ preventScroll: true });
  }

  /** Whether the form can be saved. When it can't, shows why and focuses the first problem. */
  private check(): boolean {
    this.tried.set(true);
    // Clearing a half-typed date part by part doesn't always send an input event, so read the box again.
    this.setContract(this.dialog().nativeElement.querySelector<HTMLInputElement>('#ef-contract')!);
    if (!this.problems().size) return true;
    afterNextRender(
      () =>
        this.dialog()
          .nativeElement.querySelector<HTMLElement>(
            '[aria-invalid="true"], .pos-spots.invalid button',
          )
          ?.focus(),
      { injector: this.injector },
    );
    return false;
  }

  protected remove(): void {
    const base = this.base();
    if (!base) return;
    if (base.target) this.store.removeTarget(base.id);
    else this.store.removePlayer(base.id);
    // Their details or row went too, so the focus goes to what happened, with its Undo.
    afterNextRender(
      () => {
        if (this.doc.activeElement !== this.doc.body) return;
        this.doc.querySelector<HTMLElement>('.notice')?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected cancel(): void {
    this.store.closeEditor();
  }

  /** Esc and the dialog's own close both end up here. */
  protected onClose(): void {
    if (this.store.editing() !== null) this.store.closeEditor();
  }

  /** Fills the form from a player, or one field of it. */
  private fill(player: Player | null, only?: FmField): void {
    const boxes = only ? (BOXES_OF[only] ?? [only as Box]) : ALL_BOXES;
    this.put(boxValues(player), boxes);
    if (!only) this.filledFrom = player;
    if (!only || only === 'positions') this.current.set(player ? bestSpot(player) : null);
  }

  /** Takes over what changed about the player elsewhere, except in boxes the user has changed here. */
  private followPlayer(before: Player, now: Player): void {
    const was = boxValues(before);
    const is = boxValues(now);
    const follow = ALL_BOXES.filter((box) => {
      // Signed: the date typed here was for the contract with the old club.
      if (box === 'contract' && before.target !== now.target) return true;
      return !sameData(was[box], is[box]) && sameData(this.boxes[box](), was[box]);
    });
    this.put(is, follow);
  }

  private put(values: Record<Box, unknown>, boxes: Box[]): void {
    for (const box of boxes) (this.boxes[box] as WritableSignal<unknown>).set(values[box]);
    if (boxes.includes('contract')) this.contractBad.set(false);
  }
}

// prettier-ignore
const BOXES = [
  'name', 'known', 'age', 'nationality', 'team', 'squadStatus', 'club', 'priority', 'askingPrice', 'wage', 'note',
  'homegrown', 'transferStatus', 'ability', 'potential', 'potentialMax', 'contract', 'positions',
] as const;
type Box = (typeof BOXES)[number];

const ALL_BOXES: Box[] = [...BOXES];
const BOXES_OF: Partial<Record<FmField, Box[]>> = {
  potential: ['potential', 'potentialMax'],
  contractExpires: ['contract'],
};

/** What each box of the form holds for a player, or for someone new. */
function boxValues(p: Player | null): Record<Box, unknown> {
  return {
    name: p?.name ?? '',
    known: p?.known ?? '',
    age: p ? String(p.age) : '',
    nationality: p?.nationality ?? '',
    team: p ? teamOf(p) : 'first',
    squadStatus: p?.squadStatus ?? '',
    club: p?.club ?? '',
    priority: p?.priority ?? '',
    askingPrice: p?.askingPrice ?? '',
    wage: p?.wage ?? '',
    note: p?.note ?? '',
    homegrown: p?.homegrown ?? '',
    transferStatus: p?.transferStatus ?? '',
    ability: p?.ability ?? 2,
    potential: p?.potential ?? 2,
    potentialMax: p?.potentialMax ?? null,
    contract: (p?.target ? p.clubContract : p?.contractExpires) ?? '',
    positions: { ...(p?.positions ?? {}) },
  };
}

function bestSpot(p: Player): PositionCode | null {
  const spots = Object.entries(p.positions) as [PositionCode, number][];
  return spots.sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function newPlayerId(): string {
  return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
