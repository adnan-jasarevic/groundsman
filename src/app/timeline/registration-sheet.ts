import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RuleSet } from '../domain/models';
import { isEdited, presetOf } from '../domain/registration';
import { mergeRules } from './merge-rules';
import { PlanStore } from '../state/plan-store';
import { Icon } from '../ui/icon';

type NumberField = 'maxSquad' | 'homegrownPlaces' | 'clubPlaces' | 'freeAge';

const FIELDS: { key: NumberField; label: string; note: string }[] = [
  { key: 'maxSquad', label: 'Squad size, most', note: 'Players who need registering.' },
  { key: 'homegrownPlaces', label: 'Homegrown places', note: 'Lost when not filled.' },
  {
    key: 'clubPlaces',
    label: 'Of those, club-trained',
    note: 'Only club-trained players fill these.',
  },
  {
    key: 'freeAge',
    label: 'Free if aged, at most',
    note: 'At the start of the season. 0 for nobody.',
  },
];

/** The side sheet for turning rule sets on and off and changing their numbers. */
@Component({
  selector: 'app-registration-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <dialog #sheet class="editor rg-sheet" aria-labelledby="rg-sheet-title" (close)="onClose()">
      @if (open()) {
        <form class="editor-form" novalidate (submit)="$event.preventDefault(); submit()">
          <header class="editor-head">
            <div>
              <h2 id="rg-sheet-title">Registration rules</h2>
              <p>
                Checked for {{ store.hasOtherTeams() ? 'the first team in ' : '' }}every season on
                the timeline, with players a year older each season.
              </p>
            </div>
            <button
              type="button"
              class="icon-btn"
              (click)="open.set(false)"
              aria-label="Close without saving"
            >
              <app-icon name="close" [size]="18" />
            </button>
          </header>

          <div class="rg-sh-body">
            @for (r of draft(); track r.id; let i = $index) {
              <fieldset class="rg-card" [class.off]="!r.on">
                <legend class="sr-only">{{ r.name || 'New rule set' }}</legend>
                <div class="rg-card-head">
                  @if (r.preset) {
                    <h3>{{ r.name }}</h3>
                    <small>{{ edited(r) ? 'Preset, changed' : 'Preset' }}</small>
                  } @else {
                    <label class="sr-only" [for]="'rg-name-' + i">Name</label>
                    <input
                      class="rg-name"
                      [id]="'rg-name-' + i"
                      type="text"
                      maxlength="40"
                      placeholder="Name, e.g. Veikkausliiga"
                      [value]="r.name"
                      [attr.aria-invalid]="tried() && !r.name.trim()"
                      (input)="set(i, 'name', val($event))"
                    />
                  }
                  <label class="rg-switch">
                    <input
                      type="checkbox"
                      role="switch"
                      [checked]="r.on"
                      (change)="set(i, 'on', checked($event))"
                    />
                    <span class="sr-only">Check {{ r.name || 'this rule set' }}</span>
                    <i aria-hidden="true"></i>
                  </label>
                </div>
                <div class="rg-fields">
                  @for (f of fields; track f.key) {
                    <div class="ef-field">
                      <label [for]="'rg-' + f.key + '-' + i">{{ f.label }}</label>
                      <input
                        [id]="'rg-' + f.key + '-' + i"
                        type="number"
                        inputmode="numeric"
                        min="0"
                        max="99"
                        [value]="r[f.key]"
                        [attr.aria-invalid]="tried() && problems()[i].has(f.key)"
                        [attr.aria-describedby]="'rg-' + f.key + '-' + i + '-note'"
                        (input)="setNumber(i, f.key, val($event))"
                      />
                      <small [id]="'rg-' + f.key + '-' + i + '-note'">{{ f.note }}</small>
                    </div>
                  }
                </div>
                <label class="rg-check">
                  <input
                    type="checkbox"
                    [checked]="r.freeClubOnly"
                    (change)="set(i, 'freeClubOnly', checked($event))"
                  />
                  Only club-trained young players are free
                </label>
                <p class="rg-sum" [class.ef-error]="tried() && problems()[i].size">
                  @if (problems()[i].size) {
                    {{ problemText(i) }}
                  } @else {
                    {{ summary(r) }}
                  }
                </p>
                <div class="rg-card-foot">
                  @if (r.preset) {
                    @if (edited(r)) {
                      <button type="button" class="text-btn" (click)="reset(i)">
                        Reset to preset
                      </button>
                    }
                  } @else {
                    <button type="button" class="text-btn danger" (click)="remove(i)">
                      Remove
                    </button>
                  }
                </div>
              </fieldset>
            }
            <button type="button" class="btn rg-add" (click)="add()">
              <app-icon name="plus" [size]="14" />Add a rule set
            </button>
          </div>

          <footer class="editor-foot">
            <button type="submit" class="btn primary">Save rules</button>
            <button type="button" class="btn" (click)="open.set(false)">Cancel</button>
          </footer>
        </form>
      }
    </dialog>
  `,
})
export class RegistrationSheet {
  protected readonly store = inject(PlanStore);
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  readonly open = model(false);

  protected readonly fields = FIELDS;
  protected readonly draft = signal<RuleSet[]>([]);
  /** The rules as they were when the sheet opened. */
  private opened: RuleSet[] = [];
  protected readonly tried = signal(false);

  protected readonly problems = computed(() =>
    this.draft().map((r) => {
      const out = new Set<NumberField | 'name'>();
      for (const f of FIELDS) {
        const v = r[f.key];
        if (!Number.isInteger(v) || v < 0 || v > 99) out.add(f.key);
      }
      if (r.maxSquad < 1) out.add('maxSquad');
      if (r.homegrownPlaces > r.maxSquad) out.add('homegrownPlaces');
      if (r.clubPlaces > r.homegrownPlaces) out.add('clubPlaces');
      if (!r.preset && !r.name.trim()) out.add('name');
      return out;
    }),
  );

  constructor() {
    effect(() => {
      const open = this.open();
      untracked(() => {
        const dialog = this.dialog().nativeElement;
        if (!open) {
          if (dialog.open) dialog.close();
          return;
        }
        this.opened = this.store.rules();
        this.draft.set(this.opened.map((r) => ({ ...r })));
        this.tried.set(false);
        afterNextRender(
          () => {
            if (!dialog.open) dialog.showModal();
          },
          { injector: this.injector },
        );
      });
    });
  }

  protected edited(rule: RuleSet): boolean {
    return isEdited(rule);
  }

  protected summary(r: RuleSet): string {
    const open = r.maxSquad - Math.min(r.homegrownPlaces, r.maxSquad);
    const parts = [`Up to ${r.maxSquad} players, at most ${open} not homegrown`];
    if (r.clubPlaces) parts.push(`${r.clubPlaces} places for club-trained players`);
    if (r.freeAge)
      parts.push(
        `${r.freeClubOnly ? 'club-trained players' : 'players'} ${r.freeAge} or under are free`,
      );
    return parts.join('; ') + '.';
  }

  protected problemText(i: number): string {
    const p = this.problems()[i];
    const rule = this.draft()[i];
    const whole = FIELDS.every(
      ({ key }) => Number.isInteger(rule[key]) && rule[key] >= 0 && rule[key] <= 99,
    );
    const numbers = 'Use whole numbers from 0 to 99, and a squad of at least 1.';
    if (p.has('name')) return 'Give this rule set a name.';
    if (!whole) return numbers;
    if (p.has('homegrownPlaces')) return "Homegrown places can't be more than the squad size.";
    if (p.has('clubPlaces')) return "Club-trained places can't be more than the homegrown places.";
    return numbers;
  }

  protected set<K extends keyof RuleSet>(i: number, key: K, value: RuleSet[K]): void {
    this.draft.update((rules) => rules.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  }

  protected setNumber(i: number, key: NumberField, raw: string): void {
    this.set(i, key, raw.trim() === '' ? NaN : Number(raw));
  }

  protected reset(i: number): void {
    const preset = presetOf(this.draft()[i]);
    if (preset)
      this.draft.update((rules) => rules.map((r, j) => (j === i ? { ...preset, on: r.on } : r)));
  }

  protected add(): void {
    this.draft.update((rules) => [
      ...rules,
      {
        id: `own-${Date.now().toString(36)}`,
        name: '',
        on: true,
        maxSquad: 25,
        homegrownPlaces: 8,
        clubPlaces: 0,
        freeAge: 0,
        freeClubOnly: false,
      },
    ]);
    const i = this.draft().length - 1;
    afterNextRender(() => document.getElementById(`rg-name-${i}`)?.focus(), {
      injector: this.injector,
    });
  }

  protected remove(i: number): void {
    this.draft.update((rules) => rules.filter((_, j) => j !== i));
  }

  protected submit(): void {
    this.tried.set(true);
    const bad = this.problems().findIndex((p) => p.size > 0);
    if (bad >= 0) {
      afterNextRender(
        () =>
          this.dialog().nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        { injector: this.injector },
      );
      return;
    }
    const edited = this.draft().map((r) => ({ ...r, name: r.name.trim() }));
    this.store.setRules(mergeRules(this.opened, edited, this.store.rules()));
    this.open.set(false);
  }

  /** Esc and the dialog's own close both end up here. */
  protected onClose(): void {
    if (this.open()) this.open.set(false);
  }

  protected val(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }
}
