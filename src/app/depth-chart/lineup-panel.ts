import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  output,
  signal,
} from '@angular/core';
import { MAX_LINEUP_NAME } from '../domain/lineups';
import { PlanStore } from '../state/plan-store';
import { Icon } from '../ui/icon';

type Panel = 'list' | 'new' | 'rename';

/** What the lineup button opens: the formation's lineups, and a form to add or rename one. */
@Component({
  selector: 'app-lineup-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { '(window:resize)': 'place()' },
  template: `
    <div class="switch-panel lu-panel" id="lineup-panel" [class.leftwards]="leftwards()">
      @if (panel() === 'list') {
        <ul class="switch-saves" [attr.aria-label]="'Lineups for ' + store.formation().name">
          @for (l of store.lineups(); track l.id) {
            <li>
              <button
                type="button"
                class="switch-save"
                [class.on]="l.id === store.lineupId()"
                [attr.aria-current]="l.id === store.lineupId() ? 'true' : null"
                (click)="pick(l.id)"
              >
                <span class="lu-name">{{ l.name }}</span>
                @if (l.id === store.lineupId()) {
                  <app-icon name="check" class="switch-check" />
                }
              </button>
            </li>
          }
        </ul>
        @if (!many()) {
          <p class="lu-note">Add another to try things without touching this one.</p>
        }
        <div class="switch-actions">
          <button type="button" class="switch-action lu-new" (click)="show('new')">
            <app-icon name="plus" />New lineup
          </button>
          <button type="button" class="switch-action lu-rename" (click)="show('rename')">
            <app-icon name="pencil" /><span class="lu-name">Rename {{ store.lineup().name }}</span>
          </button>
          @if (many()) {
            <button type="button" class="switch-action" (click)="remove()">
              <app-icon name="minus" /><span class="lu-name">Delete {{ store.lineup().name }}</span>
            </button>
          }
        </div>
      } @else {
        <form class="lu-form" novalidate (submit)="$event.preventDefault(); submit()">
          <div class="ef-field">
            <label for="lu-name">{{ panel() === 'new' ? 'New lineup' : 'Lineup name' }}</label>
            <input
              id="lu-name"
              type="text"
              autocomplete="off"
              [attr.maxlength]="maxName"
              [value]="name()"
              (input)="name.set($any($event.target).value); problem.set('')"
              [attr.aria-invalid]="!!problem()"
              aria-describedby="lu-problem"
            />
            <small id="lu-problem" class="ef-error" aria-live="polite">{{ problem() }}</small>
          </div>
          @if (panel() === 'new') {
            <fieldset class="lu-from">
              <legend>Start with</legend>
              <label>
                <input
                  type="radio"
                  name="lu-from"
                  [checked]="from() === 'copy'"
                  (change)="from.set('copy')"
                />
                <span class="lu-name">A copy of {{ store.lineup().name }}</span>
              </label>
              <label>
                <input
                  type="radio"
                  name="lu-from"
                  [checked]="from() === 'empty'"
                  (change)="from.set('empty')"
                />
                <span>Empty positions</span>
              </label>
            </fieldset>
          }
          <div class="lu-foot">
            <button type="submit" class="btn primary">
              {{ panel() === 'new' ? 'Add lineup' : 'Save name' }}
            </button>
            <button type="button" class="btn" (click)="cancel(panel())">Cancel</button>
          </div>
        </form>
      }
    </div>
  `,
  styles: `
    .lu-panel {
      width: 290px;
      font: 500 14px/1.4 var(--ui);
    }

    .lu-panel ul,
    .lu-panel .switch-actions {
      grid-template-columns: minmax(0, 1fr);
    }

    .lu-panel .icon {
      flex: none;
    }

    .lu-panel .switch-action > .icon {
      width: 20px;
    }

    .lu-name {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .lu-note {
      padding: 2px 8px 6px;
      color: var(--chalk-3);
      font-size: 13px;
      font-weight: 400;
    }

    .lu-form {
      display: grid;
      gap: 12px;
      padding: 8px;
    }

    .lu-form .ef-error:empty {
      display: none;
    }

    .lu-from {
      display: grid;
      gap: 2px;
      min-width: 0;
      border: 0;
    }

    .lu-from legend {
      padding: 0 0 4px;
      color: var(--chalk-2);
    }

    .lu-from label {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 32px;
      cursor: pointer;
    }

    .lu-from input {
      flex: none;
      margin: 0;
      accent-color: var(--turf-b);
    }

    .lu-foot {
      display: flex;
      gap: 8px;
    }

    @media (min-width: 761px) {
      .switch-panel.lu-panel.leftwards {
        right: 0;
        left: auto;
        transform-origin: top right;
      }
    }

    @media (max-width: 760px) {
      .switch-panel.lu-panel {
        right: 0;
        left: 0;
        width: auto;
      }
    }
  `,
})
export class LineupPanel {
  protected readonly store = inject(PlanStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** Done: the button closes the panel and takes focus back. */
  readonly closed = output<void>();

  protected readonly maxName = MAX_LINEUP_NAME;
  protected readonly panel = signal<Panel>('list');
  protected readonly name = signal('');
  protected readonly from = signal<'copy' | 'empty'>('copy');
  protected readonly problem = signal('');

  /** Opens to the left, where there's no room on the right of the button. */
  protected readonly leftwards = signal(false);

  constructor() {
    afterNextRender(() => this.place());
  }

  protected place(): void {
    const { nativeElement } = this.host;
    const button = nativeElement.parentElement!.getBoundingClientRect();
    const panel = nativeElement.querySelector<HTMLElement>('.lu-panel')!;
    const room = nativeElement.ownerDocument.documentElement.clientWidth;
    this.leftwards.set(button.left + panel.offsetWidth > room - 8);
  }

  protected many(): boolean {
    return this.store.lineups().length > 1;
  }

  protected pick(id: string): void {
    this.store.openLineup(id);
    this.closed.emit();
  }

  protected show(panel: 'new' | 'rename'): void {
    this.name.set(panel === 'new' ? this.nextName() : this.store.lineup().name);
    this.from.set('copy');
    this.problem.set('');
    this.panel.set(panel);
    this.focus<HTMLInputElement>('#lu-name', (input) => input.select());
  }

  protected cancel(from: Panel): void {
    this.panel.set('list');
    this.focus(from === 'new' ? '.lu-new' : '.lu-rename');
  }

  protected remove(): void {
    this.store.deleteLineup();
    this.closed.emit();
  }

  protected submit(): void {
    const name = this.name().trim().replace(/\s+/g, ' ');
    const renaming = this.panel() === 'rename';
    const taken = this.store
      .lineups()
      .some(
        (l) =>
          l.name.toLowerCase() === name.toLowerCase() &&
          !(renaming && l.id === this.store.lineupId()),
      );
    if (!name || taken) {
      this.problem.set(name ? `This formation already has a ${name}.` : 'Give the lineup a name.');
      this.focus('#lu-name');
      return;
    }
    if (!renaming) this.store.addLineup(name, this.from());
    else if (name !== this.store.lineup().name) this.store.renameLineup(name);
    this.closed.emit();
  }

  private nextName(): string {
    const taken = new Set(this.store.lineups().map((l) => l.name.toLowerCase()));
    for (let n = this.store.lineups().length + 1; ; n++) {
      if (!taken.has(`lineup ${n}`)) return `Lineup ${n}`;
    }
  }

  private focus<T extends HTMLElement>(selector: string, then?: (el: T) => void): void {
    afterNextRender(
      () => {
        const el = this.host.nativeElement.querySelector<T>(selector);
        el?.focus();
        if (el) then?.(el);
      },
      { injector: this.injector },
    );
  }
}
