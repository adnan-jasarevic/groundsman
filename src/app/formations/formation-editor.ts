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
  untracked,
  viewChild,
} from '@angular/core';
import {
  cellId,
  cellPosition,
  formationCells,
  GRID_COLS,
  GRID_ROW_LABEL,
  GRID_ROWS,
  GridRow,
  OUTFIELD,
  parseCell,
} from '../domain/formations';
import { POSITION_LABEL } from '../domain/models';
import { PlanStore } from '../state/plan-store';
import { Icon } from '../ui/icon';

/** Builds or changes a custom formation on FM's tactics grid: one goalkeeper and ten outfield places. */
@Component({
  selector: 'app-formation-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <dialog #sheet class="editor formation-sheet" aria-labelledby="fe-title" (close)="onClose()">
      @if (store.editingFormation() !== null) {
        <form class="editor-form" novalidate (submit)="$event.preventDefault(); submit()">
          <header class="editor-head">
            <div>
              <h2 id="fe-title">{{ editingId() ? 'Edit formation' : 'New formation' }}</h2>
              <p>Pick ten places on the pitch. The goalkeeper is always there.</p>
            </div>
            <button
              type="button"
              class="icon-btn"
              (click)="cancel()"
              aria-label="Close without saving"
            >
              <app-icon name="close" [size]="18" />
            </button>
          </header>

          <div class="editor-body fe-body">
            <div class="ef-field">
              <label for="fe-name">Name</label>
              <input
                id="fe-name"
                type="text"
                autocomplete="off"
                maxlength="40"
                [value]="name()"
                (input)="name.set(val($event))"
                [attr.aria-invalid]="tried() && !name().trim()"
                aria-describedby="fe-name-note"
              />
              <small id="fe-name-note">
                @if (tried() && !name().trim()) {
                  <span class="ef-error">Give the formation a name.</span>
                } @else {
                  Shown in the formation list for this save.
                }
              </small>
            </div>

            <fieldset class="fe-grid" aria-describedby="fe-count">
              <legend class="sr-only">Places</legend>
              <svg class="markings" aria-hidden="true">
                <rect width="100%" height="100%" />
                <line x1="0" y1="50%" x2="100%" y2="50%" />
                <circle cx="50%" cy="50%" r="12.4%" />
                <rect x="24%" width="52%" height="13%" />
                <rect x="24%" y="87%" width="52%" height="13%" />
              </svg>
              @for (row of rows; track row) {
                <div class="fe-row" role="group" [attr.aria-label]="rowLabel[row]">
                  @for (col of cols; track col) {
                    <button
                      type="button"
                      class="fe-cell"
                      [attr.aria-pressed]="has(row, col)"
                      [disabled]="!has(row, col) && full()"
                      (click)="toggle(row, col)"
                      [attr.aria-label]="cellLabel(row, col)"
                    >
                      <span>{{ label[position(row, col)] }}</span>
                    </button>
                  }
                </div>
              }
              <div class="fe-row" role="group" aria-label="Goalkeeper">
                <span class="fe-cell fe-gk"><span>GK</span></span>
              </div>
            </fieldset>
            <p
              id="fe-count"
              class="fe-count"
              [class.ef-error]="tried() && cells().length !== outfield"
              aria-live="polite"
            >
              @if (shape(); as text) {
                <span class="fe-shape">{{ text }}</span>
              }
              <span>
                {{ cells().length }} of {{ outfield }} places picked.
                {{
                  full()
                    ? 'To move someone, take a place off first.'
                    : 'Pick ' + (outfield - cells().length) + ' more.'
                }}
              </span>
            </p>
          </div>

          <footer class="editor-foot">
            <button type="submit" class="btn primary">
              {{ editingId() ? 'Save formation' : 'Add formation' }}
            </button>
            <button type="button" class="btn" (click)="cancel()">Cancel</button>
            @if (editingId(); as id) {
              <button type="button" class="text-btn danger" (click)="store.deleteFormation(id)">
                Delete formation
              </button>
            }
          </footer>
        </form>
      }
    </dialog>
  `,
})
export class FormationEditor {
  protected readonly store = inject(PlanStore);
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  protected readonly rows = GRID_ROWS;
  protected readonly cols = Array.from({ length: GRID_COLS }, (_, i) => i);
  protected readonly rowLabel = GRID_ROW_LABEL;
  protected readonly label = POSITION_LABEL;
  protected readonly outfield = OUTFIELD;
  protected readonly position = cellPosition;

  protected readonly name = signal('');
  protected readonly cells = signal<string[]>([]);
  protected readonly tried = signal(false);
  protected readonly full = computed(() => this.cells().length >= OUTFIELD);

  /** The formation in numbers, from the back: "4-2-3-1". */
  protected readonly shape = computed(() =>
    [...GRID_ROWS]
      .reverse()
      .map((row) => this.cells().filter((cell) => parseCell(cell)?.row === row).length)
      .filter((n) => n > 0)
      .join('-'),
  );

  /** The custom formation being changed; null when making a new one. */
  protected readonly editingId = computed(() => {
    const id = this.store.editingFormation();
    return id && id !== 'new' ? id : null;
  });

  constructor() {
    // Fill the form when the sheet opens: an existing custom formation, or a copy of the current one.
    effect(() => {
      const editing = this.store.editingFormation();
      untracked(() => {
        const dialog = this.dialog().nativeElement;
        if (editing === null) {
          if (dialog.open) dialog.close();
          return;
        }
        const custom = this.store.save().formations?.find((f) => f.id === editing);
        const current = this.store.formation();
        this.name.set(custom?.name ?? `${current.name} (mine)`);
        this.cells.set(custom ? [...custom.cells] : formationCells(current));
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

  protected has(row: GridRow, col: number): boolean {
    return this.cells().includes(cellId(row, col));
  }

  protected toggle(row: GridRow, col: number): void {
    const id = cellId(row, col);
    this.cells.update((cells) =>
      cells.includes(id)
        ? cells.filter((c) => c !== id)
        : cells.length < OUTFIELD
          ? [...cells, id]
          : cells,
    );
  }

  protected cellLabel(row: GridRow, col: number): string {
    const side = ['left', 'centre-left', 'centre', 'centre-right', 'right'][col];
    return `${POSITION_LABEL[cellPosition(row, col)]}, ${GRID_ROW_LABEL[row].toLowerCase()}, ${side}`;
  }

  protected val(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected submit(): void {
    this.tried.set(true);
    const name = this.name().trim().replace(/\s+/g, ' ');
    if (!name || this.cells().length !== OUTFIELD) return;
    this.store.saveFormation({
      id: this.editingId() ?? newFormationId(),
      name,
      cells: [...this.cells()],
    });
  }

  protected cancel(): void {
    this.store.editingFormation.set(null);
  }

  /** Esc and the dialog's own close both end up here. */
  protected onClose(): void {
    if (this.store.editingFormation() !== null) this.store.editingFormation.set(null);
  }
}

function newFormationId(): string {
  return `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
