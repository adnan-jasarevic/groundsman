import {
  computed,
  effect,
  inject,
  Injectable,
  InjectionToken,
  linkedSignal,
  signal,
} from '@angular/core';
import { FICTIONAL_SAVE } from '../../testing/fictional-save';
import { BY_HAND, fmName, recordEdit, recordName } from '../domain/manual-edits';
import { buildFormation, FORMATIONS, slotLabel } from '../domain/formations';
import { firstLineup, isPlainSet, Lineup, LineupSet, newLineupId } from '../domain/lineups';
import {
  byTeam,
  compareTeams,
  CustomFormation,
  DepthPlan,
  Player,
  RuleSet,
  SaveFile,
  seasonLabel,
  teamOf,
} from '../domain/models';
import { checkRegistration, defaultRules } from '../domain/registration';
import { signed } from '../domain/signed';
import {
  autoAssign,
  ContractState,
  contractState,
  isLoanedOut,
  seasonFlags,
  shortName,
} from '../domain/projection';
import {
  firstOpen,
  fitTiers,
  isGap,
  lastOpen,
  MAX_TIERS,
  MIN_TIERS,
  playersOf,
  putAt,
  trimTiers,
  without,
} from '../domain/tiers';
import { BackupEntry, localDate } from './backup';
import { allStored, getItem, padOpen, setItem } from './browser-storage';
import { sameData } from './same-data';
import { SaveLibrary } from './save-library';
import { readPlans, storedLibrary, StoredPlans } from './save-storage';
import { ThemeStore } from './theme';

export { MAX_TIERS, MIN_TIERS };
export const DEFAULT_TIERS = 3;
export const SEASONS_AHEAD = 3;
/** How long a notice and its Undo stay in view, in ms. */
const NOTICE_FRESH = 12_000;

/**
 * The save the planner opens: the one saved in this browser, else the
 * development squad in development builds, else none. Specs provide their own.
 * ngDevMode (not isDevMode()) lets production builds leave the development squad out.
 */
export const SAVE = new InjectionToken<SaveFile | null>('SAVE', {
  providedIn: 'root',
  factory: () => inject(SaveLibrary).active() ?? (typeof ngDevMode === 'undefined' || ngDevMode ? FICTIONAL_SAVE : null),
});

/** Stand-in while there's no squad, so the planner's views stay empty rather than missing. */
const NO_SAVE: SaveFile = {
  id: 'none',
  name: '',
  club: '',
  shortCode: '',
  game: 'FM27',
  seasonStyle: 'split',
  currentSeason: new Date().getFullYear(),
  dataAsOf: '',
  dataNote: '',
  players: [],
  shortlist: [],
};

@Injectable({ providedIn: 'root' })
export class PlanStore {
  private readonly library = inject(SaveLibrary);
  private readonly initial = inject(SAVE);
  private readonly themes = inject(ThemeStore);
  readonly save = signal<SaveFile>(this.initial ?? NO_SAVE);
  /** False until a save is imported or started by hand (or a sample squad is loaded). */
  readonly hasSave = signal(this.initial !== null);
  readonly baseSeason = computed(() => this.save().currentSeason);
  readonly seasonStyle = computed(() => this.save().seasonStyle);
  readonly seasons = computed(() =>
    Array.from({ length: SEASONS_AHEAD + 1 }, (_, i) => this.baseSeason() + i),
  );
  readonly season = signal(this.save().currentSeason);

  private readonly stored = readPlans(this.save().id);
  readonly formationId = signal(formationIn(this.save(), this.stored?.formationId));
  readonly tiers = signal(this.stored?.tiers ?? DEFAULT_TIERS);
  /** Every lineup the user has arranged, by lineup id: all formations, not just what's on screen. */
  private readonly plans = signal<Record<string, DepthPlan>>(this.stored?.plans ?? {});
  /** Formations with more than their first lineup, or with that one renamed. */
  private readonly lineupSets = signal<Record<string, LineupSet>>(this.stored?.lineups ?? {});
  /** Lineups this tab has had, so it never drops one that another tab added. */
  private known = lineupIds(this.lineupSets());

  readonly selectedId = signal<string | null>(null);
  /** When on, dragging a player to another position adds them as cover instead of moving them. Remembered in this browser. */
  readonly coverMode = linkedSignal(() => readCoverMode());
  /** Polite announcement for screen readers and the inline notice line. */
  readonly notice = signal('');
  /** The notice was just said: screens keep it and its Undo in view for a while. */
  readonly noticeFresh = signal(false);
  /** One-step undo offered next to the notice, cleared by the next action. */
  readonly undo = signal<(() => void) | null>(null);
  /** The player open in the edit sheet: an id, 'new' for adding one, or null when closed. */
  readonly editing = signal<string | null>(null);
  /** The position open in the add sheet, or null when closed. */
  readonly addingTo = signal<string | null>(null);
  /** The open tier the add sheet was opened from; null for the first open one. */
  readonly addingTier = signal<number | null>(null);

  /** Presets first, then the formations the user built for this save. */
  readonly formations = computed(() => [
    ...FORMATIONS,
    ...(this.save().formations ?? []).map(buildFormation),
  ]);

  readonly formation = computed(
    () => this.formations().find((f) => f.id === this.formationId()) ?? FORMATIONS[0],
  );

  /** This formation's lineups; there is always at least one. */
  readonly lineups = computed(() => this.setOf(this.formationId()).list);
  readonly lineupId = computed(() => this.setOf(this.formationId()).open);
  readonly lineup = computed(() => this.lineups().find((l) => l.id === this.lineupId())!);
  /** The open lineup's name where it needs saying: empty for people who only keep one. */
  readonly lineupName = computed(() => (this.lineups().length > 1 ? this.lineup().name : ''));

  /** The formation open in the formation sheet: a custom formation's id, 'new', or null when closed. */
  readonly editingFormation = signal<string | null>(null);

  readonly byId = computed(() => {
    const map = new Map<string, Player>();
    for (const p of [...this.save().players, ...this.save().shortlist]) map.set(p.id, p);
    return map;
  });

  readonly plan = computed<DepthPlan>(() => {
    const existing = this.plans()[this.lineupId()];
    if (existing) return knownOnly(existing, this.byId());
    const base = this.baseSeason();
    const here = this.save().players.filter(
      (p) =>
        // Youth and reserve players start on the bench; the user puts them in the lineup.
        teamOf(p) === 'first' &&
        contractState(p, base, this.seasonStyle(), base) !== 'left' &&
        !isLoanedOut(p, base, base),
    );
    return autoAssign(this.formation(), here, this.tiers());
  });

  /**
   * True once the user has arranged this lineup by hand. Until then the plan
   * is worked out from the squad, so players added one by one find their own places.
   */
  readonly arranged = computed(() => this.lineupId() in this.plans());

  readonly placedIds = computed(() => new Set(playersOf(Object.values(this.plan().slots).flat())));

  /** Everyone without a place in the lineup: by team, then strongest first. */
  readonly bench = computed(() =>
    this.save()
      .players.filter((p) => !this.placedIds().has(p.id))
      .sort((a, b) => compareTeams(a, b) || b.ability - a.ability || a.name.localeCompare(b.name)),
  );

  /** The club's teams that have players, the first team on top. */
  readonly teams = computed(() => byTeam(this.save().players).map((g) => g.team));
  readonly hasOtherTeams = computed(() => this.teams().some((team) => team !== 'first'));

  readonly shortlist = computed(() => this.save().shortlist);

  readonly flags = computed(() =>
    seasonFlags(
      this.formation(),
      this.plan(),
      this.byId(),
      this.baseSeason(),
      this.season(),
      this.seasonStyle(),
      (p) => this.hides(p),
    ),
  );

  /** Slots with one or no active player, drawn as worn turf: slot id to 'no-cover' or 'empty'. */
  readonly wornSlots = computed(() => {
    const map = new Map<string, 'no-cover' | 'empty'>();
    for (const f of this.flags()) {
      if (f.kind === 'no-cover' || f.kind === 'empty') map.set(f.slotId!, f.kind);
    }
    return map;
  });

  /** The save's registration rule sets; the presets, switched off, until the user changes them. */
  readonly rules = computed(() => this.save().rules ?? defaultRules());

  /** Each rule set that's on, checked in every season on the timeline. */
  readonly registration = computed(() =>
    this.rules()
      .filter((r) => r.on)
      .map((rule) => ({
        rule,
        seasons: this.seasons().map((season) =>
          checkRegistration(rule, this.save().players, this.baseSeason(), season, this.seasonStyle()),
        ),
      })),
  );

  readonly selected = computed(() => {
    const id = this.selectedId();
    return id ? (this.byId().get(id) ?? null) : null;
  });

  constructor() {
    effect(() => this.storePlans());
    effect((onCleanup) => {
      const says = this.notice();
      this.undo();
      this.noticeFresh.set(!!says);
      if (!says) return;
      const timer = setTimeout(() => this.noticeFresh.set(false), NOTICE_FRESH);
      onCleanup(() => clearTimeout(timer));
    });
  }

  /** The open save as it is now, including changes the browser wouldn't store. */
  entry(): { save: SaveFile; plans: StoredPlans } {
    return { save: this.save(), plans: this.storedPlans() };
  }

  /** Every save in the list as it is now, the open one from memory. */
  entries(): BackupEntry[] {
    return this.library.saves().flatMap(({ id }) => {
      const entry = this.hasSave() && id === this.save().id ? this.entry() : this.library.entry(id);
      return entry ? [entry] : [];
    });
  }

  /** What was last stored, or taken over from another tab, to write only what changed here. */
  private written: unknown[] = [];

  private planState(): unknown[] {
    return [this.save(), this.formationId(), this.tiers(), this.plans(), this.lineupSets()];
  }

  private storePlans(): void {
    const state = this.planState();
    if (!this.hasSave() || state.every((value, i) => value === this.written[i])) return;
    this.written = state;
    this.library.putPlans(this.save().id, this.storedPlans(), this.known);
    // The site data was cleared while this tab was open: the squad has to come along again.
    if (this.library.activeId() === this.save().id && !storedLibrary()) this.library.put(this.save());
  }

  /**
   * Stores the open save again, over anything newer. For what the browser wouldn't
   * store before: it exists in this tab only, and reading the save again would drop it.
   */
  storeAgain(): void {
    if (!this.hasSave() || this.library.activeId() !== this.save().id) return;
    this.library.put(this.save());
    this.library.putPlans(this.save().id, this.storedPlans(), this.known);
  }

  /** Stores the latest change to the open save now, for whoever reads it from the browser next. */
  flush(): void {
    if (this.hasSave() && this.library.activeId() === this.save().id) this.storePlans();
  }

  /** Says something that happened to the saves by itself. */
  announce(text: string): void {
    this.notice.set(text);
    this.undo.set(null);
  }

  /**
   * Takes over what another tab, or the user's account, has stored since. The
   * formation, lineup and season on screen stay, as far as they still exist.
   */
  follow(news = 'Up to date with your other tab'): void {
    // The tutorial's squad is this tab's alone. Neither cleared site data nor a full
    // browser is a reason to drop what is only here.
    if (padOpen() || !allStored() || !storedLibrary()) return;
    if (!this.hasSave()) {
      this.library.reload(null);
      // Still none: what was said about the last one stays.
      if (this.library.activeId()) this.reopen(null);
      return;
    }
    const { id, name } = this.save();
    const listed = this.library.activeId() === id;
    // A change made here a moment ago is stored first, so it isn't mistaken for an old one.
    if (listed) this.storePlans();
    this.library.reload(id);
    if (!listed) return;
    const entry = this.library.activeId() === id ? this.library.entry(id) : null;
    if (!entry) {
      this.reopen(null);
      this.announce(`${name} was deleted in another tab`);
      return;
    }
    if (this.takeOver(entry)) this.say(news);
  }

  private takeOver({ save, plans }: BackupEntry): boolean {
    const savedElsewhere = !sameData(save, this.save());
    const plansElsewhere = !!plans && !sameData(planContents(plans), planContents(this.storedPlans()));
    if (!savedElsewhere && !plansElsewhere) return false;
    if (savedElsewhere) {
      const base = this.baseSeason();
      this.save.set(save);
      if (this.baseSeason() !== base) this.season.set(this.baseSeason());
    }
    if (plans && plansElsewhere) {
      const mine = this.lineupSets();
      const sets = Object.entries(plans.lineups ?? {}).map(([formationId, set]) => {
        const open = mine[formationId]?.open ?? formationId;
        return [formationId, set.list.some((l) => l.id === open) ? { ...set, open } : set] as const;
      });
      this.tiers.set(plans.tiers);
      this.plans.set(plans.plans);
      this.lineupSets.set(Object.fromEntries(sets));
      for (const id of lineupIds(this.lineupSets())) this.known.add(id);
    }
    if (!this.formations().some((f) => f.id === this.formationId())) {
      this.formationId.set(formationIn(this.save(), plans?.formationId));
    }
    this.written = this.planState();
    this.closeWhatIsGone();
    return true;
  }

  /** Closes what is open for a player, position or formation that another tab has taken away. */
  private closeWhatIsGone(): void {
    const has = (id: string | null) => !!id && this.byId().has(id);
    const editing = this.editing();
    if (editing && editing !== 'new' && editing !== 'new-target' && !has(editing)) this.closeEditor();
    if (!has(this.selectedId())) this.selectedId.set(null);
    if (!this.formation().slots.some((s) => s.id === this.addingTo())) this.closeAdd();
    const formation = this.editingFormation();
    if (formation && formation !== 'new' && !this.formations().some((f) => f.id === formation)) {
      this.editingFormation.set(null);
    }
  }

  private storedPlans(): StoredPlans {
    const lineups = this.lineupSets();
    return {
      formationId: this.formationId(),
      tiers: this.tiers(),
      plans: this.plans(),
      ...(Object.keys(lineups).length ? { lineups } : {}),
    };
  }

  private setOf(formationId: string): LineupSet {
    return this.lineupSets()[formationId] ?? firstLineup(formationId);
  }

  private putSet(formationId: string, set: LineupSet): void {
    this.lineupSets.update((sets) => {
      const next = { ...sets, [formationId]: set };
      if (isPlainSet(formationId, set)) delete next[formationId];
      return next;
    });
  }

  slotsOf(playerId: string): { slotId: string; tier: number }[] {
    const out: { slotId: string; tier: number }[] = [];
    for (const slot of this.formation().slots) {
      const tier = (this.plan().slots[slot.id] ?? []).indexOf(playerId);
      if (tier >= 0) out.push({ slotId: slot.id, tier });
    }
    return out;
  }

  slotLabel(slotId: string): string {
    const slot = this.formation().slots.find((s) => s.id === slotId);
    return slot ? slotLabel(this.formation(), slot) : slotId;
  }

  setSeason(season: number): void {
    this.season.set(season);
  }

  setFormation(id: string): void {
    const formation = this.formations().find((f) => f.id === id);
    if (!formation) return;
    this.formationId.set(id);
    this.say(`Formation changed to ${formation.name}${this.lineupName() ? `, ${this.lineupName()}` : ''}`);
  }

  /** Opens another lineup of this formation. */
  openLineup(id: string): void {
    const set = this.setOf(this.formationId());
    const lineup = set.list.find((l) => l.id === id);
    if (!lineup || id === set.open) return;
    this.putSet(this.formationId(), { ...set, open: id });
    this.say(`Switched to ${lineup.name}`);
  }

  /**
   * Adds a lineup to this formation and opens it: a copy of the one on screen,
   * or with every position open. Either way it counts as arranged by the user,
   * so it stays as it was made when the squad changes.
   */
  addLineup(name: string, from: 'copy' | 'empty'): void {
    const formationId = this.formationId();
    const set = this.setOf(formationId);
    const lineup: Lineup = { id: newLineupId(), name };
    const slots = from === 'copy' ? this.plan().slots : {};
    this.known.add(lineup.id);
    this.plans.update((plans) => ({
      ...plans,
      [lineup.id]: {
        formationId,
        tiers: this.tiers(),
        slots: Object.fromEntries(this.formation().slots.map((s) => [s.id, [...(slots[s.id] ?? [])]])),
      },
    }));
    this.putSet(formationId, { open: lineup.id, list: [...set.list, lineup] });
    this.say(`${name} added and open`);
  }

  renameLineup(name: string): void {
    const set = this.setOf(this.formationId());
    const list = set.list.map((l) => (l.id === set.open ? { ...l, name } : l));
    this.putSet(this.formationId(), { ...set, list });
    this.say(`Lineup renamed to ${name}`);
  }

  /** Deletes the open lineup and opens the one before it, with an undo. A formation's last one stays. */
  deleteLineup(): void {
    const formationId = this.formationId();
    const set = this.setOf(formationId);
    if (set.list.length < 2) return;
    const at = set.list.findIndex((l) => l.id === set.open);
    const { name } = set.list[at];
    const previous = this.plans();
    const list = set.list.filter((l) => l.id !== set.open);
    const open = list[Math.max(0, at - 1)];
    this.putSet(formationId, { open: open.id, list });
    this.plans.update((plans) => {
      const next = { ...plans };
      delete next[set.open];
      return next;
    });
    this.say(`${name} deleted, ${open.name} is open`, () => {
      this.plans.set(previous);
      this.putSet(formationId, set);
      this.say(`${name} is back`);
    });
  }

  /**
   * Adds or updates a custom formation and switches to it. In every lineup,
   * players in positions the formation no longer has go back to the bench.
   */
  saveFormation(custom: CustomFormation): void {
    const save = this.save();
    const list = save.formations ?? [];
    const existed = list.some((f) => f.id === custom.id);
    this.commitSave({
      ...save,
      formations: existed ? list.map((f) => (f.id === custom.id ? custom : f)) : [...list, custom],
    });
    const keep = new Set([...custom.cells, 'gk']);
    const previousPlans = this.plans();
    const next = { ...previousPlans };
    let dropped = 0;
    for (const { id } of this.setOf(custom.id).list) {
      const plan = next[id];
      if (!plan) continue;
      const slots = Object.entries(plan.slots);
      if (slots.some(([slot, ids]) => !keep.has(slot) && playersOf(ids).length)) dropped++;
      next[id] = { ...plan, slots: Object.fromEntries(slots.filter(([slot]) => keep.has(slot))) };
    }
    this.plans.set(next);
    const previousId = this.formationId();
    this.formationId.set(custom.id);
    this.editingFormation.set(null);
    const text = existed ? `${custom.name} saved` : `${custom.name} added and in use`;
    if (!dropped) {
      this.say(text);
      return;
    }
    const where = this.lineups().length > 1 ? ` in ${dropped} of its ${this.lineups().length} lineups` : '';
    this.say(`${text}. Players in the places you took off left them${where}`, () => {
      this.commitSave(save);
      this.plans.set(previousPlans);
      this.formationId.set(previousId);
      this.say(`${custom.name} is as it was`);
    });
  }

  /** Deletes a custom formation and all its lineups, with an undo. */
  deleteFormation(id: string): void {
    const save = this.save();
    const custom = save.formations?.find((f) => f.id === id);
    if (!custom) return;
    const previousPlans = this.plans();
    const previousId = this.formationId();
    const set = this.setOf(id);
    this.commitSave({ ...save, formations: save.formations!.filter((f) => f.id !== id) });
    this.plans.update((plans) => {
      const next = { ...plans };
      for (const lineup of set.list) delete next[lineup.id];
      return next;
    });
    this.putSet(id, firstLineup(id));
    if (previousId === id) this.formationId.set(FORMATIONS[0].id);
    this.editingFormation.set(null);
    const lineups = set.list.length > 1 ? ` and its ${set.list.length} lineups` : '';
    this.say(`${custom.name}${lineups} deleted`, () => {
      this.commitSave(save);
      this.plans.set(previousPlans);
      this.putSet(id, set);
      this.formationId.set(previousId);
      this.say(`${custom.name} is back`);
    });
  }

  /**
   * Sets how deep positions go. Only the open lineup is cut to fit: a deeper
   * one keeps everyone, and shows them, so nobody is lost where it can't be seen.
   */
  setTiers(tiers: number): void {
    const next = Math.min(MAX_TIERS, Math.max(MIN_TIERS, tiers));
    const placed = this.placedIds().size;
    const previous = { tiers: this.tiers(), plans: this.plans() };
    this.tiers.set(next);
    let dropped = 0;
    let closed = false;
    if (this.arranged()) {
      this.update((slots) => {
        for (const id of Object.keys(slots)) {
          const before = slots[id];
          slots[id] = fitTiers(before, next);
          const cut = playersOf(before).length - playersOf(slots[id]).length;
          dropped += cut;
          closed ||= before.length - slots[id].length > cut;
        }
      }, next);
    } else {
      // Still worked out from the squad: storing it now would bench everyone added later.
      dropped = Math.max(0, placed - this.placedIds().size);
    }
    let text = `Depth set to ${next} tiers`;
    if (dropped) text += `, ${dropped} ${dropped === 1 ? 'player' : 'players'} moved to the bench`;
    if (closed) text += '. Players moved up into open tiers to fit';
    const deeper = this.lineups().filter((l) => l.id !== this.lineupId() && depthOf(this.plans()[l.id]) > next);
    if (deeper.length) text += `. ${deeper.map((l) => l.name).join(', ')} ${deeper.length === 1 ? 'keeps' : 'keep'} everyone`;
    this.say(
      text,
      dropped || closed
        ? () => {
            this.tiers.set(previous.tiers);
            this.plans.set(previous.plans);
            this.say('Change undone');
          }
        : null,
    );
  }

  /**
   * Move a player between slots or to and from the bench (slot id null). With
   * copy, the player keeps their place in `from` and also covers `to`.
   */
  move(playerId: string, from: string | null, to: string | null, index: number, copy = false): void {
    const player = this.byId().get(playerId);
    if (!player) return;
    // Picked before the formation changed: there is no such position any more.
    if (to && !this.formation().slots.some((s) => s.id === to)) return;
    if (to && copy && !this.plan().slots[to]?.includes(playerId)) index = this.nextTier(to, index);
    const previous = this.plans();
    const before = this.plan().slots;
    const undo = () => {
      this.plans.set(previous);
      this.say('Change undone');
    };
    let pushed: string | undefined;
    this.update((slots) => {
      if (from && from !== to && !copy) slots[from] = without(slots[from], (id) => id === playerId);
      if (!to) return;
      const placed = this.placeIn(slots[to], playerId, index);
      pushed = placed.pushed;
      slots[to] = placed.ids;
    });
    const name = this.nameOf(player);
    const after = this.plan().slots;
    const left = from && from !== to ? this.hiddenMoves(before[from] ?? [], after[from]) : '';
    const leftText = left && `. ${left} at ${this.slotLabel(from!)}`;
    if (!to) {
      const covers = !!from && this.placedIds().has(playerId);
      this.say(
        (covers
          ? `${name} no longer covers ${this.slotLabel(from)}`
          : player.target
            ? `${name} taken off the plan`
            : `${name} moved to the bench`) + leftText,
        undo,
      );
      return;
    }
    const where = `${this.slotLabel(to)}, ${tierName(after[to].indexOf(playerId))}`;
    let text = copy ? `${name} also covers ${where}` : `${name} placed at ${where}`;
    if (pushed && pushed !== playerId) {
      const out = this.byId().get(pushed)!;
      text += `. ${this.nameOf(out)} ${this.placedIds().has(pushed) ? 'dropped out of that position' : out.target ? 'taken off the plan' : 'moved to the bench'}`;
    }
    const moved = this.hiddenMoves(before[to] ?? [], after[to]);
    if (moved) text += `. ${moved}`;
    this.say(text + leftText, undo);
  }

  setCoverMode(on: boolean): void {
    this.coverMode.set(on);
    setItem(COVER_KEY, on ? 'on' : 'off');
  }

  /** A position's tiers with a player put in at one, and who that pushes out once the card is full. */
  placeIn(current: string[], playerId: string, index: number): { ids: string[]; pushed?: string } {
    const room = Math.max(this.tiers(), current.length);
    const ids = putAt(current, playerId, Math.min(index, room - 1));
    if (ids.length <= room) return { ids };
    // Push out someone who has already left before anyone still at the club.
    let at = -1;
    for (let i = ids.length - 1; i >= 0; i--) {
      const p = this.byId().get(ids[i]);
      if (ids[i] !== playerId && p && this.isLeft(p)) {
        at = i;
        break;
      }
    }
    const [pushed] = ids.splice(at < 0 ? ids.length - 1 : at, 1);
    return { ids, pushed };
  }

  /**
   * Puts a player at a tier of a position, the first open one by default, keeping
   * any other places they have. On a full card they take the last tier and
   * someone drops out.
   */
  addTo(playerId: string, slotId: string, tier?: number): void {
    const list = this.plan().slots[slotId] ?? [];
    if (list.includes(playerId)) return;
    this.move(playerId, null, slotId, this.nextTier(slotId, tier), this.placedIds().has(playerId));
  }

  /**
   * The tier the next player added to a position gets: the one asked for, or the
   * first open one. With no room there or below, it's the nearest open one above,
   * so nobody is pushed out. On a full card it's the one asked for, else the last.
   */
  nextTier(slotId: string, at?: number): number {
    const list = this.plan().slots[slotId] ?? [];
    const room = Math.max(this.tiers(), list.length);
    const open = lastOpen(list, room);
    return Math.min(at ?? firstOpen(list), open < 0 ? room - 1 : open);
  }

  /** Opens the add sheet for a position, or for one of its open tiers. */
  openAdd(slotId: string, tier: number | null = null): void {
    this.addingTier.set(tier);
    this.addingTo.set(slotId);
  }

  closeAdd(): void {
    this.addingTo.set(null);
    this.addingTier.set(null);
  }

  /**
   * Add a player as extra cover in another slot, keeping their current places. They
   * take the tier nextTier gives, but never push anyone out of a full position.
   */
  addCover(playerId: string, to: string, at?: number): void {
    const list = this.plan().slots[to] ?? [];
    const player = this.byId().get(playerId);
    if (!player) return;
    if (list.includes(playerId)) {
      this.say(`${this.nameOf(player)} already plays ${this.slotLabel(to)}. Pick another position to cover`);
      return;
    }
    if (lastOpen(list, Math.max(this.tiers(), list.length)) < 0) {
      const hidden = list.map((id) => this.byId().get(id)!).filter((p) => p && this.hides(p));
      const counting = hidden.length ? `, counting ${hidden.map((p) => this.nameOf(p)).join(', ')}` : '';
      this.say(`${this.slotLabel(to)} is full${counting}. Raise the depth or move someone out first`);
      return;
    }
    this.move(playerId, null, to, this.nextTier(to, at), true);
  }

  resetPlan(): void {
    const id = this.lineupId();
    const previous = this.plans()[id];
    this.plans.update((plans) => {
      const next = { ...plans };
      delete next[id];
      return next;
    });
    this.say(
      `${this.lineupName() || 'Plan'} rebuilt from the squad`,
      previous
        ? () => {
            this.plans.update((plans) => ({ ...plans, [id]: previous }));
            this.say('Your previous plan is back');
          }
        : null,
    );
  }

  /**
   * Stores an import. As a new save it opens with a fresh depth chart; as an
   * update, players who left come off every lineup and everyone else keeps their
   * places. Returns false if the browser refused to store it.
   */
  applyImport(save: SaveFile, leavingIds: string[], asNew: boolean, count = save.players.length): boolean {
    const n = `${count} ${count === 1 ? 'player' : 'players'}`;
    if (asNew) {
      const stored = this.addNew(save);
      this.say(
        stored
          ? `Imported ${n} into ${save.name}`
          : `Imported ${n}. This browser wouldn't store them, so they're gone when you close the tab`,
      );
      return stored;
    }
    const stored = this.hasSave() && this.library.put(save);
    if (this.hasSave()) this.save.set(save);
    this.plans.set(withoutPlayers(this.plans(), leavingIds));
    this.season.set(save.currentSeason);
    this.selectedId.set(null);
    this.say(
      stored
        ? `Imported ${n} from FM`
        : `Imported ${n}. This browser wouldn't store them, so they're gone when you close the tab`,
    );
    return stored;
  }

  /**
   * Starts a new save without an export, to type the squad in by hand. Every
   * other save stays as it is. Returns false if the browser refused to store it.
   */
  startByHand(save: SaveFile): boolean {
    const stored = this.addNew(save);
    this.say(
      stored
        ? `${save.name} is ready. Add your first player`
        : `${save.name} is ready, but this browser wouldn't store it, so it's gone when you close the tab`,
    );
    return stored;
  }

  /**
   * Moves the save on to `next`, the same save a season later, without an import.
   * Players who go come off every lineup; everyone else keeps their places.
   */
  startSeason(next: SaveFile, goneIds: string[]): void {
    const save = this.save();
    const season = this.season();
    const previousPlans = this.plans();
    this.commitSave({ ...next, dataAsOf: this.editedOn(save) });
    this.plans.set(withoutPlayers(previousPlans, goneIds));
    this.season.set(next.currentSeason);
    if (goneIds.includes(this.selectedId() ?? '')) this.selectedId.set(null);
    const n = goneIds.length;
    const gone = n ? `, and ${n} ${n === 1 ? 'player has' : 'players have'} left the squad` : '';
    this.say(`${this.seasonText(next.currentSeason)} has started${gone}`, () => {
      this.commitSave(save);
      this.plans.set(previousPlans);
      this.season.set(season);
      this.say(`Back in ${this.seasonText(save.currentSeason)}, as it was`);
    });
  }

  /** Opens another save from this browser. */
  switchTo(id: string): void {
    if (id === this.save().id && this.hasSave()) return;
    if (!allStored()) this.storeAgain();
    const entry = this.library.entry(id);
    if (!entry) return;
    this.library.setActive(id);
    this.open(entry.save, entry.plans);
    this.say(`Switched to ${entry.save.name}`);
  }

  /**
   * Reads everything from the browser again and opens a save: this one, or the last one used
   * if it's gone. One that was never in the list, such as the development squad, comes along as `unlisted`.
   */
  reopen(id: string | null, unlisted: BackupEntry | null = null): void {
    this.library.reload(id);
    const active = this.library.activeId();
    const entry = unlisted ?? (active ? this.library.entry(active) : null);
    this.editing.set(null);
    this.editingFormation.set(null);
    this.open(entry?.save ?? null, entry?.plans ?? null);
  }

  rename(id: string, name: string): void {
    // The open one from memory: storage may have refused its latest changes.
    const stored = this.hasSave() && this.save().id === id ? this.save() : this.library.entry(id)?.save;
    const trimmed = name.trim();
    if (!stored || !trimmed) return;
    const save = { ...stored, name: trimmed };
    this.library.put(save);
    if (this.save().id !== id) return;
    this.save.set(save);
    // An older Undo would bring the old name back with it.
    this.say('');
  }

  /** Deletes a save for good. If it was open, the next save opens, or none. */
  deleteSave(id: string): void {
    const wasOpen = this.save().id === id;
    this.library.remove(id);
    if (!wasOpen) return;
    const next = this.library.activeId();
    const entry = next ? this.library.entry(next) : null;
    this.open(entry?.save ?? null, entry?.plans ?? null);
  }

  /** Opens the edit sheet for a player or target, 'new' to add a player, 'new-target' to add a target. */
  edit(id: string | 'new' | 'new-target'): void {
    // The open save can be deleted elsewhere just before this.
    if (this.hasSave()) this.editing.set(id);
  }

  closeEditor(): void {
    this.editing.set(null);
  }

  /**
   * Stores a player from the edit sheet. A new id adds them as added by hand:
   * to the bench once the user has arranged the formation, else where they fit.
   * An existing one keeps FM's values for what was changed.
   * With `another`, the sheet stays open to add the next one.
   */
  savePlayer(player: Player, another = false): void {
    if (player.target) {
      this.saveTarget(player);
      if (another) this.editing.set('new-target');
      return;
    }
    const save = this.save();
    const before = save.players.find((p) => p.id === player.id);
    const next = before ? recordEdit(before, player) : { ...player, added: true };
    const players = before
      ? save.players.map((p) => (p.id === player.id ? next : p))
      : [...save.players, next];
    const placed = this.placedIds().has(next.id);
    this.commitSave({ ...save, dataAsOf: this.editedOn(save), players });
    this.editing.set(another && !before ? 'new' : null);
    if (before) {
      // A lineup nobody has arranged yet follows the squad, so it can drop who it had.
      const benched = placed && !this.placedIds().has(next.id);
      this.say(`${shortName(next)} saved${benched ? ', now on the bench' : ''}`);
      return;
    }
    const place = this.slotsOf(next.id)[0];
    const where = place ? ` at ${this.slotLabel(place.slotId)}, ${tierName(place.tier)}` : ', on the bench';
    this.say(`${shortName(next)} added to the squad${where}`);
  }

  /** The date of the data after a hand edit: today for a squad kept by hand, its export's for an imported one. */
  private editedOn(save: SaveFile): string {
    return save.dataNote === BY_HAND ? localDate() : save.dataAsOf;
  }

  setRules(rules: RuleSet[]): void {
    this.commitSave({ ...this.save(), rules });
    const on = rules.filter((r) => r.on).length;
    this.say(
      on
        ? `Registration rules saved, ${on} ${on === 1 ? 'set' : 'sets'} checked`
        : 'Registration rules saved, none checked',
    );
  }

  /** Takes a player out of the squad and every lineup. A re-import leaves them out too. */
  removePlayer(id: string): void {
    const save = this.save();
    const player = save.players.find((p) => p.id === id);
    if (!player) return;
    const previousPlans = this.plans();
    const removed = player.added ? save.removed : [...(save.removed ?? []), fmName(player)];
    const plans = withoutPlayers(previousPlans, [id]);
    this.commitSave({
      ...save,
      players: save.players.filter((p) => p.id !== id),
      ...(removed?.length ? { removed } : {}),
    });
    this.plans.set(plans);
    this.editing.set(null);
    if (this.selectedId() === id) this.selectedId.set(null);
    this.say(`${shortName(player)} removed from the squad`, () => {
      this.commitSave(save);
      this.plans.set(previousPlans);
      this.say(`${shortName(player)} is back in the squad`);
    });
  }

  /** Stores a shortlist target from the edit sheet, adding them when new. An imported one keeps FM's name too. */
  private saveTarget(target: Player): void {
    const save = this.save();
    const before = save.shortlist.find((t) => t.id === target.id);
    const next = before?.imported ? recordName(before, target) : target;
    const shortlist = before
      ? save.shortlist.map((t) => (t.id === target.id ? next : t))
      : [...save.shortlist, target];
    this.commitSave({ ...save, shortlist });
    this.editing.set(null);
    this.say(before ? `${shortName(target)} saved` : `${shortName(target)} added to the shortlist`);
  }

  /** Takes a target off the shortlist and every lineup. */
  removeTarget(id: string): void {
    const save = this.save();
    const target = save.shortlist.find((t) => t.id === id);
    if (!target) return;
    const previousPlans = this.plans();
    this.plans.set(withoutPlayers(previousPlans, [id]));
    this.commitSave({ ...save, shortlist: save.shortlist.filter((t) => t.id !== id) });
    this.editing.set(null);
    if (this.selectedId() === id) this.selectedId.set(null);
    this.say(`${shortName(target)} taken off the shortlist`, () => {
      this.commitSave(save);
      this.plans.set(previousPlans);
      this.say(`${shortName(target)} is back on the shortlist`);
    });
  }

  /**
   * Stores the shortlist as an import from FM leaves it, with an undo. Targets no
   * longer on it come off every lineup and everyone else keeps their places.
   * Returns false if the browser refused to store it.
   */
  applyShortlist(shortlist: Player[]): boolean {
    const save = this.save();
    const previousPlans = this.plans();
    const before = new Map(save.shortlist.map((t) => [t.id, t]));
    const kept = shortlist.filter((t) => before.has(t.id));
    const keptIds = new Set(kept.map((t) => t.id));
    const gone = [...before.keys()].filter((id) => !keptIds.has(id));
    const counts = [
      [shortlist.length - kept.length, 'added'],
      [kept.filter((t) => !sameData(t, before.get(t.id))).length, 'updated'],
      [gone.length, 'taken off'],
    ] as const;
    const stored = this.commitSave({ ...save, shortlist });
    if (gone.length) this.plans.set(withoutPlayers(previousPlans, gone));
    if (gone.includes(this.selectedId() ?? '')) this.selectedId.set(null);
    const what = counts.flatMap(([n, did]) => (n ? [`${n} ${did}`] : [])).join(', ');
    this.say(
      `Shortlist imported from FM: ${what || 'nothing changed'}` +
        (stored ? '' : ". This browser wouldn't store it, so it's gone when you close the tab"),
      () => {
        this.commitSave(save);
        this.plans.set(previousPlans);
        this.say('The shortlist is back as it was');
      },
    );
    return stored;
  }

  /**
   * Moves a target into the squad as signed, with their contract with the
   * club. Their places in the plan stay. A re-import never counts them as leaving.
   */
  signTarget(id: string, contractExpires: string | null): void {
    const save = this.save();
    const target = save.shortlist.find((t) => t.id === id);
    if (!target) return;
    const player: Player = { ...signed(target), added: true };
    if (contractExpires) player.contractExpires = contractExpires;
    else delete player.contractExpires;
    this.commitSave({
      ...save,
      players: [...save.players, player],
      shortlist: save.shortlist.filter((t) => t.id !== id),
    });
    this.say(`${shortName(player)} signed and added to the squad`, () => {
      this.commitSave(save);
      this.say(`${shortName(target)} is back on the shortlist`);
    });
  }

  isLeft(player: Player): boolean {
    return this.contractOf(player) === 'left';
  }

  /**
   * Left out of a season because they're gone by then and Settings hides them.
   * Only on screen: they keep their place in the plan, which every season shares.
   */
  hides(player: Player, season = this.season()): boolean {
    return (
      this.themes.leavers() === 'hidden' &&
      contractState(player, season, this.seasonStyle(), this.baseSeason()) === 'left'
    );
  }

  /** A player's name in a message, which has to say so when it's nowhere on screen. */
  nameOf(player: Player): string {
    return shortName(player) + (this.hides(player) ? ' (hidden)' : '');
  }

  /** "J. Berg (hidden) moves to backup": who a change to a position moves without it being seen. */
  hiddenMoves(before: string[], after: string[]): string {
    return after
      .map((id, tier) => ({ player: this.byId().get(id), tier, from: before.indexOf(id) }))
      .filter(({ player, tier, from }) => player && from >= 0 && from !== tier && this.hides(player))
      .map(({ player, tier }) => `${this.nameOf(player!)} moves to ${tierName(tier)}`)
      .join(', ');
  }

  /** Contract state in the selected season. */
  contractOf(player: Player): ContractState {
    return contractState(player, this.season(), this.seasonStyle(), this.baseSeason());
  }

  /** "2026/27" or "2048", depending on the save's league. */
  seasonText(season: number): string {
    return seasonLabel(season, this.seasonStyle());
  }

  /** Stores a new save next to the others and opens it. Returns false if storage refused. */
  private addNew(save: SaveFile): boolean {
    const stored = this.library.add([{ save, plans: null }]);
    this.library.setActive(save.id);
    this.open(save, null);
    return stored;
  }

  private open(save: SaveFile | null, stored: StoredPlans | null): void {
    this.save.set(save ?? NO_SAVE);
    this.hasSave.set(save !== null);
    this.season.set((save ?? NO_SAVE).currentSeason);
    this.formationId.set(formationIn(this.save(), stored?.formationId));
    this.tiers.set(stored?.tiers ?? DEFAULT_TIERS);
    this.plans.set(stored?.plans ?? {});
    this.lineupSets.set(stored?.lineups ?? {});
    this.known = lineupIds(this.lineupSets());
    this.selectedId.set(null);
    this.closeAdd();
    this.say('');
  }

  /**
   * Updates the open save, storing it when it's one of the user's own. Returns false
   * if storage refused, or if no save is open: then there is nothing to update.
   */
  private commitSave(save: SaveFile): boolean {
    if (!this.hasSave()) return false;
    this.save.set(save);
    return this.library.activeId() !== save.id || this.library.put(save);
  }

  /** Says what the user just did. With no save open it wasn't kept, whatever it was. */
  private say(text: string, undo: (() => void) | null = null): void {
    const kept = this.hasSave() || !text;
    this.notice.set(kept ? text : 'Nothing was saved, because no save is open');
    this.undo.set(kept ? undo : null);
  }

  private update(mutate: (slots: Record<string, string[]>) => void, tiers = this.tiers()): void {
    const current = this.plan();
    const slots: Record<string, string[]> = {};
    for (const slot of this.formation().slots) slots[slot.id] = [...(current.slots[slot.id] ?? [])];
    mutate(slots);
    for (const id of Object.keys(slots)) slots[id] = trimTiers(slots[id]);
    this.plans.update((plans) => ({
      ...plans,
      [this.lineupId()]: { formationId: this.formationId(), tiers, slots },
    }));
  }
}

const COVER_KEY = 'groundsman.dragAddsCover';

/** On unless the user has switched it off. */
function readCoverMode(): boolean {
  return getItem(COVER_KEY) !== 'off';
}

/** A formation this save has: a stored id can be of one that was deleted since, also in another tab. */
function formationIn(save: SaveFile, id: string | undefined): string {
  const known = [...FORMATIONS, ...(save.formations ?? [])].some((f) => f.id === id);
  return known ? id! : FORMATIONS[0].id;
}

function lineupIds(sets: Record<string, LineupSet>): Set<string> {
  return new Set(Object.values(sets).flatMap((set) => set.list.map((l) => l.id)));
}

/** What plans hold, without which formation and lineup are on screen: that's each tab's own. */
function planContents({ tiers, plans, lineups = {} }: StoredPlans): unknown {
  const lists = Object.entries(lineups).map(([id, { list }]) => [id, list]);
  return { tiers, plans, lineups: Object.fromEntries(lists) };
}

/** The most tiers any position of a plan goes. */
function depthOf(plan: DepthPlan | undefined): number {
  return Math.max(0, ...Object.values(plan?.slots ?? {}).map((ids) => ids.length));
}

/** A stored plan without ids that no longer belong to anyone, so tiers count only people. */
function knownOnly(plan: DepthPlan, byId: Map<string, Player>): DepthPlan {
  const lists = Object.entries(plan.slots);
  if (lists.every(([, ids]) => ids.every((id) => isGap(id) || byId.has(id)))) return plan;
  return {
    ...plan,
    slots: Object.fromEntries(lists.map(([slot, ids]) => [slot, without(ids, (id) => !byId.has(id))])),
  };
}

/** Every plan with these players taken out of it. */
function withoutPlayers(
  plans: Record<string, DepthPlan>,
  gone: string[],
): Record<string, DepthPlan> {
  const out: Record<string, DepthPlan> = {};
  for (const [fid, plan] of Object.entries(plans)) {
    const slots: Record<string, string[]> = {};
    for (const [slot, ids] of Object.entries(plan.slots)) slots[slot] = without(ids, (x) => gone.includes(x));
    out[fid] = { ...plan, slots };
  }
  return out;
}

export function tierName(tier: number): string {
  return tier === 0 ? 'starter' : tier === 1 ? 'backup' : `${['3rd', '4th', '5th'][tier - 2] ?? `${tier + 1}th`} choice`;
}
