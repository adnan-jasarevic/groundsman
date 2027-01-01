import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  formatStars,
  GameVersion,
  Player,
  POSITION_LABEL,
  PositionCode,
  seasonLabel,
  SeasonStyle,
  Team,
  TEAM_LABEL,
  teamOf,
  TEAMS,
} from '../domain/models';
import { turnLines } from '../domain/new-season';
import { FeedbackStore } from '../feedback/feedback-store';
import { HelpButton } from '../help/help-button';
import { PlanStore, tierName } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { suggestName } from '../state/save-storage';
import { Icon } from '../ui/icon';
import {
  buildSave,
  guessCurrentSeason,
  guessSeasonStyle,
  ImportPreview,
  planImport,
  StayingPlayer,
} from './import-plan';
import { decodeExport } from './decode-export';
import { FileTeam, mostlyGone, ofTeam, suggestTeam, theTeam, wrongTeamNotice } from './file-team';
import { FIRST_SEASON, GAMES } from './manual-save';
import { ManualStart } from './manual-start';
import { abilityNotices, fileNotices, ImportNotices, rowNotices } from './import-notices';
import { looksLikeShortlist, parseShortlist, ShortlistImport } from './parse-shortlist';
import { COLUMNS, ImportedPlayer, ImportError, parseSquad, readSheet, SquadImport } from './parse-squad';
import { ShortlistPreviewPanel } from './shortlist-preview';

const MAX_BYTES = 5_000_000;
/** FM's own files, which only FM can read. */
const FM_FILE = /\.(fmf|slf)$/i;
const FORMAT_NAME = { html: 'web page', text: 'text', csv: 'CSV' } as const;

interface Loaded {
  /** The file's letters had to be guessed, so names can be wrong. */
  guessed: boolean;
  result: SquadImport;
  /** The same file read as a shortlist. */
  shortlist: ShortlistImport;
  fileName: string;
}

/** What a file holds. Exports don't say, so the user has the last word. */
type FileKind = 'squad' | 'shortlist';

@Component({
  selector: 'app-import-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink, HelpButton, ManualStart, ImportNotices, ShortlistPreviewPanel],
  templateUrl: './import-page.html',
  host: {
    class: 'page',
    // A file let go beside the box would open in place of the app.
    '(window:dragover)': 'keepFile($event)',
    '(window:drop)': 'keepFile($event)',
  },
})
export class ImportPage {
  protected readonly feedback = inject(FeedbackStore);
  protected readonly store = inject(PlanStore);
  private readonly router = inject(Router);
  private readonly library = inject(SaveLibrary);
  private readonly injector = inject(Injector);

  /** The form for starting a save without an export, in place of the file drop. */
  protected readonly manual = signal(false);
  protected readonly loaded = signal<Loaded | null>(null);
  protected readonly error = signal('');
  protected readonly dragOver = signal(false);
  protected readonly pasteOpen = signal(false);
  protected readonly pasteText = signal('');
  protected readonly showUnchanged = signal(false);
  /** Hand edits the user wants FM's value for, as "playerId:field". */
  protected readonly useFm = signal<ReadonlySet<string>>(new Set());
  /** Removed players to bring back, by FM name. */
  protected readonly bringBack = signal<ReadonlySet<string>>(new Set());
  /** Answers on whether a target is the player in the export, by target id. */
  protected readonly joined = signal<ReadonlyMap<string, boolean>>(new Map());
  /** Where players missing from the file moved to, by player id. The others left. */
  protected readonly moved = signal<ReadonlyMap<string, Team>>(new Map());
  /** Ids of players of another team who are in the file's team now. */
  protected readonly switched = signal<ReadonlySet<string>>(new Set());
  /** The team picked for each new player of a whole club, by row. */
  private readonly newTeams = signal<ReadonlyMap<ImportedPlayer, Team>>(new Map());
  /** The later season only corrects a wrong one. */
  protected readonly sameSeason = signal(false);

  /** Set when the save being updated was deleted in another tab: its name. */
  private readonly lost = signal('');

  protected readonly club = signal('');
  /** The club typed for a new save, kept while Update is chosen. */
  private newClub = '';
  /** Typed by the user; until then the name follows the club. */
  protected readonly typedName = signal<string | null>(null);
  /** The open save, which an import can update; a sample squad doesn't count. */
  protected readonly current = computed(() =>
    this.store.hasSave() && !this.store.save().sample ? this.store.save() : null,
  );

  /** Update the open save, or start a new one. "Add save" links here with ?as=new. */
  protected readonly target = signal<'update' | 'new'>('update');
  protected readonly asNew = computed(() => this.target() === 'new' || !this.current());

  protected readonly kind = signal<FileKind>('squad');
  /** What the page was opened for, when its address says: ?as=shortlist or ?as=new. */
  private asked: FileKind | null = null;

  /** The game whose export steps are open at first. */
  protected readonly howToFor = computed<GameVersion>(() => this.current()?.game ?? 'FM27');

  /** The squad an import would replace, or none when it starts a new save. */
  private readonly existing = computed(() => (this.asNew() ? null : this.current()));

  protected readonly teams = TEAMS;
  protected readonly teamLabel = TEAM_LABEL;
  protected readonly teamOf = teamOf;
  protected readonly theTeam = theTeam;
  /** Set by the user, since a file doesn't say; until then the team most of its players are in. */
  private readonly pickedTeam = signal<FileTeam | null>(null);
  private readonly suggestedTeam = computed(() => {
    const [loaded, save] = [this.loaded(), this.existing()];
    return loaded && save ? suggestTeam(loaded.result.players, save) : undefined;
  });
  protected readonly team = computed<FileTeam>(() => this.pickedTeam() ?? this.suggestedTeam() ?? 'first');
  /** The one team the file is about. Nobody is in another team when it's the whole club. */
  protected readonly fileTeam = computed<Team>(() => {
    const team = this.team();
    return team === 'club' ? 'first' : team;
  });
  protected readonly teamHint = computed(() => {
    const team = this.team();
    if (team === 'club') {
      return this.existing()
        ? 'Anyone missing from the file counts as leaving, whichever team they’re in.'
        : 'Pick a team for each player below.';
    }
    if (!this.existing()) return `Everyone in the file goes in the ${theTeam(team)}.`;
    if (team !== 'first' && !this.pickedTeam()) {
      return `Suggested, as most of these players are in your ${theTeam(team)}.`;
    }
    return `Only ${ofTeam(team)} players missing from the file count as leaving.`;
  });
  /** Set when most of the chosen team would leave. */
  protected readonly wrongTeam = computed(() => {
    const [save, preview] = [this.existing(), this.preview()];
    return save && preview
      ? wrongTeamNotice(mostlyGone(save.players, preview.missing, this.team()), this.team())
      : '';
  });
  /** What "your ..." is in the preview: the squad, or the file's team below the first. */
  protected readonly yourTeam = computed(() => {
    const team = this.team();
    return team === 'first' || team === 'club' ? 'squad' : theTeam(team);
  });

  protected readonly games = GAMES;
  /** Set by the user, since an export doesn't say which game it's from; until then an update keeps the save's own. */
  private readonly pickedGame = signal<GameVersion | null>(null);
  /** Set by the user; until then an update keeps the save's own and a new save takes the export's best guess. */
  private readonly pickedStyle = signal<SeasonStyle | null>(null);
  /** Typed by the user, null while the box holds no whole number. */
  private readonly typedSeason = signal<number | null | undefined>(undefined);

  protected readonly game = computed<GameVersion>(
    () => this.pickedGame() ?? this.existing()?.game ?? 'FM27',
  );
  protected readonly style = computed<SeasonStyle>(
    () =>
      this.pickedStyle() ??
      this.existing()?.seasonStyle ??
      guessSeasonStyle(this.loaded()?.result.players ?? []) ??
      'split',
  );
  private readonly guessedSeason = computed(() =>
    guessCurrentSeason(this.loaded()?.result.players ?? [], this.style()),
  );
  /** Only the user moves a save on to another season, so an update never guesses one. */
  protected readonly season = computed<number | null>(() => {
    const typed = this.typedSeason();
    if (typed !== undefined) return typed;
    return this.existing()?.currentSeason ?? this.guessedSeason() ?? FIRST_SEASON[this.game()];
  });
  protected readonly seasonHint = computed(() => {
    if (!this.asNew()) return 'As in your save. Change it only when your game is in another season.';
    return this.guessedSeason() === undefined
      ? `${this.game()}'s first season, as the file has no contract dates. Check it matches your save.`
      : 'Taken from the earliest contract end. Check it matches your save.';
  });

  protected readonly suggestedName = computed(() =>
    suggestName(
      this.club() || 'New save',
      this.library.saves().map((s) => s.name),
    ),
  );
  protected readonly saveName = computed(() => this.typedName() ?? this.suggestedName());

  private readonly canBeSeason = computed(() => {
    const season = this.season();
    return season !== null && season >= 1900 && season <= 2300;
  });

  protected readonly preview = computed<ImportPreview | null>(() => {
    const loaded = this.loaded();
    return loaded && this.kind() === 'squad'
      ? planImport(loaded.result.players, this.existing(), loaded.result.issues, {
          useFm: this.useFm(),
          bringBack: this.bringBack(),
          season: this.canBeSeason() ? this.season() : null,
          sameSeason: this.sameSeason(),
          joined: this.joined(),
          team: this.team(),
          moved: this.moved(),
          switched: this.switched(),
          newTeams: this.newTeams(),
        })
      : null;
  });

  /** How many the button says: players of teams the file isn't about aren't imported. */
  protected readonly importCount = computed(() => {
    const preview = this.preview();
    return preview ? preview.players.length - preview.untouched.length : 0;
  });

  protected readonly allSwitched = computed(
    () => !!this.preview()?.otherTeam.every((p) => this.switched().has(p.id)),
  );

  /** The team all new players are in, or null when they differ. */
  protected readonly allNewIn = computed<Team | null>(() => {
    const teams = new Set(this.preview()?.arriving.map(teamOf));
    return teams.size === 1 ? [...teams][0] : null;
  });

  /** Players with changes first. On phones the unchanged ones stay folded until asked for. */
  protected readonly stayingOrdered = computed(() => {
    const staying = this.preview()?.staying ?? [];
    const flagged = (s: StayingPlayer) => s.unread || s.changes.length > 0;
    return [...staying.filter(flagged), ...staying.filter((s) => !flagged(s))];
  });

  protected readonly unchangedCount = computed(
    () => (this.preview()?.staying ?? []).filter((s) => !s.unread && !s.changes.length).length,
  );

  protected readonly fileLine = computed(() => {
    const loaded = this.loaded();
    if (!loaded) return '';
    const shortlist = this.kind() === 'shortlist';
    const n = (shortlist ? loaded.shortlist : loaded.result).players.length;
    const what = `${FORMAT_NAME[loaded.result.format]} export · ${n} ${n === 1 ? 'player' : 'players'}`;
    return shortlist ? what[0].toUpperCase() + what.slice(1) : `${this.game()} ${what}`;
  });

  /** Notices on a shortlist that aren't about its rows. */
  protected readonly shortlistNotices = computed(() => {
    const loaded = this.loaded();
    if (!loaded) return [];
    const lines = fileNotices(loaded.shortlist, loaded.guessed);
    const now = this.current();
    if (this.lost() && now) {
      lines.push(`${this.lost()} was deleted in another tab, so this would update ${now.name}.`);
    }
    return lines;
  });

  protected readonly problems = computed(() => {
    const loaded = this.loaded();
    const preview = this.preview();
    if (!loaded || !preview) return [];
    const lines = [
      ...fileNotices(loaded.result, loaded.guessed),
      ...(this.lost()
        ? [`${this.lost()} was deleted in another tab, so this import starts a new save.`]
        : []),
      ...rowNotices(loaded.result),
      ...abilityNotices(loaded.result),
    ];
    if (loaded.result.missing.includes('homegrown')) {
      const none = preview.players.filter((p) => !p.homegrown && !preview.untouched.includes(p)).length;
      if (none) {
        lines.push(
          `${none} of ${this.importCount()} players have no homegrown status. FM's Inf column shows it only when nothing else is flagged, so add the Home-Grown Status column to the view, or set it when you edit a player.`,
        );
      }
    }
    // Optional columns whose absence needs no notice: Inf, and fields set by hand as easily.
    const missing = loaded.result.missing.filter(
      (k) => k !== 'info' && k !== 'homegrown' && k !== 'transferStatus',
    );
    if (missing.length) {
      lines.push(
        `This view has no ${missing.map((k) => COLUMNS[k].label).join(', ')} column. ${
          preview.staying.length
            ? 'Players already in your save keep theirs, and new players start without.'
            : 'Those fields stay blank.'
        }`,
      );
    }
    return lines;
  });

  protected readonly splitLabel = computed(() => seasonLabel(this.season() ?? 2026, 'split'));
  protected readonly calendarLabel = computed(() => seasonLabel(this.season() ?? 2026, 'calendar'));

  protected readonly canImport = computed(
    () =>
      !!this.preview()?.players.length &&
      this.club().trim() !== '' &&
      (!this.asNew() || this.saveName().trim() !== '') &&
      this.canBeSeason(),
  );

  /** Edits kept as they are, for the footer. */
  protected readonly keptEdits = computed(
    () => (this.preview()?.edits ?? []).filter((e) => !e.useFm).length,
  );

  protected readonly hasYours = computed(() => {
    const pv = this.preview();
    return !!pv && (!!pv.turn || pv.targetsSeen.length > 0 || pv.otherTeam.length > 0 || this.hasChanged(pv));
  });

  /** Ids of the targets who join the squad with this import. */
  protected readonly joining = computed(
    () => new Set(this.preview()?.targetsSeen.flatMap((t) => (t.same ? [t.target.id] : []))),
  );

  protected readonly turnLabel = computed(() => seasonLabel(this.season() ?? 0, this.style()));

  /** What the new season does, a line for each kind of change. */
  protected readonly turnLines = computed(() => {
    const turn = this.preview()?.turn;
    if (!turn) return [];
    if (!turn.applied) return [{ text: 'Ages, loans and players marked as leaving stay as they are.', names: '' }];
    return turnLines(turn, ['player who isn’t in this export', 'players who aren’t in this export']);
  });

  protected readonly footNote = computed(() => {
    const preview = this.preview();
    if (!preview) return '';
    const kept = this.keptEdits();
    const edits = kept ? ` Your ${kept === 1 ? 'edit is' : `${kept} edits are`} kept.` : '';
    const others = preview.untouched.length && !preview.turn?.applied ? ' Your other teams stay as they are.' : '';
    return this.baseNote(preview) + others + edits;
  });

  /** Players the user added, removed or edited by hand that this import has something to say about. */
  protected hasChanged(pv: ImportPreview): boolean {
    return pv.edits.length > 0 || pv.addedKept.length > 0 || pv.removedSeen.length > 0;
  }

  private baseNote(preview: ImportPreview): string {
    if (preview.firstImport && preview.players.length && !preview.players.some((p) => teamOf(p) === 'first')) {
      const other = this.asNew() && this.current() ? ` ${this.current()!.name} stays as it is.` : '';
      return `Only the first team is placed on the depth chart, so these players start on the bench.${other}`;
    }
    if (this.asNew() && this.current()) {
      return `Groundsman builds a first depth chart for this save. ${this.current()!.name} stays as it is.`;
    }
    if (preview.firstImport) return 'Groundsman builds a first depth chart from this squad.';
    return preview.leaving.length
      ? "Your depth chart keeps everyone who's staying. Leavers come off it."
      : "Your depth chart keeps everyone who's staying.";
  }

  constructor() {
    // The page stays open when "Add save" is pressed on it, so follow the address rather than read it once.
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        const as = params.get('as');
        this.setTarget(as === 'new' ? 'new' : 'update');
        this.asked = as === 'shortlist' ? 'shortlist' : as === 'new' ? 'squad' : null;
        if (this.asked || !this.loaded()) this.kind.set(this.asked ?? 'squad');
      });
    // Another save can be opened from the rail during a preview; its details and choices are its own.
    let before = this.current();
    effect(() => {
      const now = this.current();
      untracked(() => {
        const was = before;
        before = now;
        if (!was || was.id === now?.id || !this.loaded()) return;
        if (this.target() === 'new' && this.kind() === 'squad') return;
        this.forgetChoices();
        if (this.library.saves().some((s) => s.id === was.id)) {
          this.prefill();
          return;
        }
        // Deleted in another tab. The next save opened by itself, and nobody asked to replace that one.
        this.target.set('new');
        this.forgetGameAndSeason();
        this.lost.set(was.name);
      });
    });
  }

  protected pickEdit(key: string, fm: boolean): void {
    this.useFm.update((set) => {
      const next = new Set(set);
      if (fm) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  protected pickTarget(id: string, same: boolean): void {
    this.joined.update((map) => new Map(map).set(id, same));
  }

  /** The team decides who is missing and who is new, so the answers about them go with it. */
  protected setTeam(team: string): void {
    this.pickedTeam.set(team as FileTeam);
    this.forgetTeamChoices();
  }

  /** Where a player missing from the file went: a team, or '' when they left the club. */
  protected pickMoved(id: string, team: string): void {
    this.moved.update((map) => {
      const next = new Map(map);
      if (team) next.set(id, team as Team);
      else next.delete(id);
      return next;
    });
  }

  protected toggleSwitched(id: string): void {
    this.switched.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected switchAll(): void {
    this.switched.set(new Set(this.allSwitched() ? [] : this.preview()?.otherTeam.map((p) => p.id)));
  }

  protected pickNewTeam(id: string, team: string): void {
    const row = this.preview()?.arrivingRows.get(id);
    if (row) this.newTeams.update((map) => new Map(map).set(row, team as Team));
  }

  /** Every row, so a player brought back later gets the same team. */
  protected pickAllNew(team: string): void {
    this.newTeams.set(new Map(this.loaded()?.result.players.map((row) => [row, team as Team])));
  }

  protected toggleBack(name: string): void {
    this.bringBack.update((set) => {
      const next = new Set(set);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  protected startManual(): void {
    this.error.set('');
    this.manual.set(true);
  }

  /** Back to the file drop, with focus on the button that opened the form. */
  protected cancelManual(): void {
    this.manual.set(false);
    afterNextRender(() => document.querySelector<HTMLElement>('#start-by-hand')?.focus(), {
      injector: this.injector,
    });
  }

  protected onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.readFile(file);
  }

  protected keepFile(event: DragEvent): void {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) void this.readFile(file);
  }

  protected readPaste(): void {
    this.read(this.pasteText(), 'pasted text');
  }

  protected chooseAnother(): void {
    this.lost.set('');
    this.loaded.set(null);
    this.kind.set(this.asked ?? 'squad');
    this.error.set('');
    this.showUnchanged.set(false);
    this.forgetChoices();
  }

  /** Choose another goes away with the file, so focus moves to the control for the next one. */
  protected focusFile(): void {
    afterNextRender(
      () =>
        document.querySelector<HTMLElement>('.file-pick input')?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }

  private forgetChoices(): void {
    this.useFm.set(new Set());
    this.bringBack.set(new Set());
    this.joined.set(new Map());
    this.sameSeason.set(false);
    this.pickedTeam.set(null);
    this.forgetTeamChoices();
  }

  private forgetTeamChoices(): void {
    this.moved.set(new Map());
    this.switched.set(new Set());
    this.newTeams.set(new Map());
  }

  /** The shortlist is in, and its screen shows what changed. */
  protected shortlistDone(): void {
    this.chooseAnother();
    void this.router.navigate(['/shortlist']);
  }

  protected cancel(): void {
    const back = this.kind() === 'shortlist' ? '/shortlist' : '/depth-chart';
    this.chooseAnother();
    if (this.store.hasSave()) void this.router.navigate([back]);
  }

  /** Keeps the address in step, so Add save in the menu works again after a change of mind. */
  protected choose(target: 'update' | 'new'): void {
    this.setTarget(target);
    void this.router.navigate([], {
      queryParams: { as: target === 'new' ? 'new' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected setTarget(target: 'update' | 'new'): void {
    if (target !== this.target()) this.forgetGameAndSeason();
    const wasNew = this.asNew();
    this.target.set(target);
    const mine = this.current()?.club ?? '';
    if (!this.loaded() || this.asNew() === wasNew) return;
    // The club box follows the choice: the open save's club for an update, blank for a new save until one is typed.
    if (wasNew) {
      this.newClub = this.club();
      this.club.set(mine);
    } else if (this.club() === mine) {
      this.club.set(this.newClub);
    }
  }

  protected setGame(game: GameVersion): void {
    this.pickedGame.set(game);
  }

  protected setStyle(style: SeasonStyle): void {
    this.pickedStyle.set(style);
  }

  protected setSeason(event: Event): void {
    const value = (event.target as HTMLInputElement).valueAsNumber;
    this.typedSeason.set(Number.isInteger(value) ? value : null);
  }

  protected confirm(): void {
    const preview = this.preview();
    const loaded = this.loaded();
    if (!preview || !loaded || !this.canImport()) return;
    const save = buildSave(
      preview,
      {
        name: this.asNew() ? this.saveName() : this.existing()!.name,
        club: this.club(),
        game: this.game(),
        seasonStyle: this.style(),
        currentSeason: this.season()!,
        fileName: loaded.fileName,
      },
      this.existing(),
    );
    this.store.applyImport(
      save,
      preview.leaving.map((p) => p.id),
      this.asNew(),
      this.importCount(),
    );
    this.chooseAnother();
    void this.router.navigate(['/depth-chart']);
  }

  protected positions(p: Pick<Player, 'positions'>): string {
    return (Object.entries(p.positions) as [PositionCode, number][])
      .sort((a, b) => b[1] - a[1])
      .map(([code]) => POSITION_LABEL[code])
      .join(', ');
  }

  protected year(p: Player): string {
    return p.contractExpires ? p.contractExpires.slice(0, 4) : '';
  }

  /** Ability and potential as FM's figures: "3.0 → 4.0". */
  protected figures(p: Player): string {
    return `${formatStars(p.ability)} → ${formatStars(p.potential, p.potentialMax)}`;
  }

  /** Where a leaver sits in the current plan, e.g. "D (L) starter · WB (L) backup". */
  protected placesOf(p: Player): string {
    return this.store
      .slotsOf(p.id)
      .map((pl) => `${this.store.slotLabel(pl.slotId)} ${tierName(pl.tier)}`)
      .join(' · ');
  }

  private async readFile(file: File): Promise<void> {
    if (FM_FILE.test(file.name)) {
      this.fail(
        "That is one of FM's own files, which only FM can read. Export the list from FM as a web page instead.",
      );
      return;
    }
    if (file.size > MAX_BYTES) {
      this.fail('That file is too big to be a squad or shortlist. Export a single view from FM.');
      return;
    }
    try {
      const { text, guessed } = decodeExport(new Uint8Array(await file.arrayBuffer()));
      this.read(text, file.name, guessed);
    } catch {
      this.fail("That file couldn't be opened. Try exporting it from FM again.");
    }
  }

  private read(text: string, fileName: string, guessed = false): void {
    let result: SquadImport;
    let shortlist: ShortlistImport;
    try {
      const sheet = readSheet(text);
      result = parseSquad(sheet);
      shortlist = parseShortlist(sheet);
    } catch (e) {
      this.fail(
        e instanceof ImportError
          ? e.message
          : "That doesn't look like an FM export. Save the squad or shortlist as a web page, text or CSV and try again.",
      );
      return;
    }
    if (!result.players.length || !shortlist.players.length) {
      this.fail(
        "No players could be read from that export. Check it's a list of players and that the Player, Position and Age headers match the values under them.",
      );
      return;
    }
    // With nothing to update now, a save another tab adds later isn't the one to replace.
    if (!this.current()) this.target.set('new');
    this.error.set('');
    this.pasteText.set('');
    this.pasteOpen.set(false);
    this.prefill();
    this.kind.set(
      this.asked ?? (looksLikeShortlist(shortlist, this.current()) ? 'shortlist' : 'squad'),
    );
    this.loaded.set({ result, shortlist, fileName, guessed });
  }

  /** The details as the save being updated has them, or for a new save as the export suggests. */
  private prefill(): void {
    this.club.set(this.existing()?.club ?? this.club());
    this.typedName.set(null);
    this.forgetGameAndSeason();
  }

  private forgetGameAndSeason(): void {
    this.pickedGame.set(null);
    this.pickedStyle.set(null);
    this.typedSeason.set(undefined);
    this.sameSeason.set(false);
  }

  private fail(message: string): void {
    this.loaded.set(null);
    this.error.set(message);
  }
}
