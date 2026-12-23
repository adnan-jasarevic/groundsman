import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  output,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { GameVersion, seasonLabel, SeasonStyle } from '../domain/models';
import { PlanStore } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { suggestName } from '../state/save-storage';
import { emptySave, FIRST_SEASON } from './manual-save';

/** The short form that starts a new, empty save for typing players in by hand. */
@Component({
  selector: 'app-manual-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="manual" novalidate (submit)="$event.preventDefault(); submit()">
      <p class="manual-lead">
        Set up your save, then add your players one at a time. You can still import from FM later.
        @if (openSave(); as name) {
          This makes a new save. {{ name }} stays as it is.
        }
      </p>

      <div class="import-field">
        <label for="ms-club">Club</label>
        <input
          id="ms-club"
          type="text"
          maxlength="60"
          autocomplete="off"
          placeholder="Your club's name"
          required
          [value]="club()"
          (input)="club.set(val($event))"
          [attr.aria-invalid]="!!clubError()"
          aria-describedby="ms-club-note"
        />
        <small id="ms-club-note">
          @if (clubError(); as error) {
            <span class="ef-error">{{ error }}</span>
          }
        </small>
      </div>

      <div class="import-field">
        <label for="ms-name">Save name</label>
        <input
          id="ms-name"
          type="text"
          maxlength="60"
          autocomplete="off"
          required
          [value]="name()"
          (input)="typedName.set(val($event))"
          [attr.aria-invalid]="!!nameError()"
          aria-describedby="ms-name-note"
        />
        <small id="ms-name-note">
          @if (nameError(); as error) {
            <span class="ef-error">{{ error }}</span>
          } @else {
            Tells your saves apart, e.g. "{{ club().trim() || 'Man Utd' }} 2nd go".
          }
        </small>
      </div>

      <fieldset class="import-field">
        <legend>Game</legend>
        <div class="segmented">
          @for (g of games; track g) {
            <label [class.on]="game() === g">
              <input type="radio" name="ms-game" [checked]="game() === g" (change)="game.set(g)" />
              <span>{{ g }}</span>
            </label>
          }
        </div>
      </fieldset>

      <fieldset class="import-field">
        <legend>Seasons run</legend>
        <div class="segmented">
          <label [class.on]="style() === 'split'">
            <input
              type="radio"
              name="ms-style"
              [checked]="style() === 'split'"
              (change)="style.set('split')"
            />
            <span>{{ splitLabel() }}<span class="sr-only"> (season over two years)</span></span>
          </label>
          <label [class.on]="style() === 'calendar'">
            <input
              type="radio"
              name="ms-style"
              [checked]="style() === 'calendar'"
              (change)="style.set('calendar')"
            />
            <span>{{ calendarLabel() }}<span class="sr-only"> (season in one year)</span></span>
          </label>
        </div>
      </fieldset>

      <div class="import-field">
        <label for="ms-season">Current season</label>
        <input
          id="ms-season"
          type="number"
          inputmode="numeric"
          min="1900"
          max="2300"
          required
          [value]="seasonText()"
          (input)="typedSeason.set(val($event))"
          [attr.aria-invalid]="!!seasonError()"
          aria-describedby="ms-season-note"
        />
        <small id="ms-season-note">
          @if (seasonError(); as error) {
            <span class="ef-error">{{ error }}</span>
          } @else {
            The year the season you're playing now started in.
          }
        </small>
      </div>

      <div class="manual-foot">
        <button type="submit" class="btn primary">Create save and add players</button>
        <button type="button" class="btn" (click)="cancelled.emit()">Cancel</button>
      </div>
    </form>
  `,
})
export class ManualStart {
  private readonly store = inject(PlanStore);
  private readonly library = inject(SaveLibrary);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly cancelled = output<void>();

  protected readonly games: GameVersion[] = ['FM27', 'FM26', 'FM24'];

  protected readonly club = signal('');
  /** Typed by the user; until then the name follows the club. */
  protected readonly typedName = signal<string | null>(null);
  protected readonly game = signal<GameVersion>('FM27');
  protected readonly style = signal<SeasonStyle>('split');
  /** Typed by the user; until then the season follows the game. */
  protected readonly typedSeason = signal<string | null>(null);
  /** Problems show once the form has been sent. */
  protected readonly tried = signal(false);

  /** The save that's open now, which this form never touches. */
  protected readonly openSave = computed(() =>
    this.store.hasSave() && !this.store.save().sample ? this.store.save().name : '',
  );

  private readonly names = computed(() => this.library.saves().map((s) => s.name));

  protected readonly name = computed(
    () => this.typedName() ?? (this.club().trim() ? suggestName(this.club(), this.names()) : ''),
  );

  protected readonly seasonText = computed(
    () => this.typedSeason() ?? String(FIRST_SEASON[this.game()]),
  );

  private readonly season = computed(() => {
    const season = Number(this.seasonText());
    return Number.isInteger(season) && season >= 1900 && season <= 2300 ? season : null;
  });

  protected readonly splitLabel = computed(() => this.example('split'));
  protected readonly calendarLabel = computed(() => this.example('calendar'));

  protected readonly clubError = computed(() =>
    this.tried() && !this.club().trim() ? "Add your club's name." : '',
  );

  protected readonly nameError = computed(() => {
    // Without a club there's no name yet either; asking for the club covers both.
    if (!this.tried() || (this.typedName() === null && !this.club().trim())) return '';
    const name = this.name().trim();
    if (!name) return 'Give the save a name.';
    return this.names().some((n) => n.trim().toLowerCase() === name.toLowerCase())
      ? `You already have a save called ${name}. Pick another name.`
      : '';
  });

  protected readonly seasonError = computed(() =>
    this.tried() && this.season() === null ? 'Enter a year from 1900 to 2300.' : '',
  );

  constructor() {
    afterNextRender(() => this.focus('#ms-club'));
  }

  protected val(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected submit(): void {
    this.tried.set(true);
    const season = this.season();
    if (this.clubError() || this.nameError() || season === null) {
      afterNextRender(() => this.focus('[aria-invalid="true"]'), { injector: this.injector });
      return;
    }
    this.store.startByHand(
      emptySave({
        name: this.name(),
        club: this.club(),
        game: this.game(),
        seasonStyle: this.style(),
        currentSeason: season,
      }),
    );
    void this.router.navigate(['/squad']).then(() => this.store.edit('new'));
  }

  private example(style: SeasonStyle): string {
    return seasonLabel(this.season() ?? FIRST_SEASON[this.game()], style);
  }

  private focus(selector: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus();
  }
}
