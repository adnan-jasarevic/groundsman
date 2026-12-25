import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  output,
  viewChild,
} from '@angular/core';
import { namesLine, nextSeason, turnLines } from '../domain/new-season';
import { PlanStore } from '../state/plan-store';
import { Icon } from '../ui/icon';

/** Lists what the next season changes when no import says so, and starts it. */
@Component({
  selector: 'app-next-season',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `<dialog
    #sheet
    class="confirm"
    aria-labelledby="next-season-title"
    aria-describedby="next-season-text"
    (close)="closed.emit()"
  >
    <form (submit)="$event.preventDefault(); start()">
      <h2 id="next-season-title">Start {{ label }}?</h2>
      <div id="next-season-text" class="next-season">
        <ul class="yours-also">
          @for (line of lines(); track line.text) {
            <li>
              <app-icon name="check" />
              <span
                >{{ line.text }}
                @if (line.names) {
                  <strong>{{ line.names }}</strong>
                }
              </span>
            </li>
          }
        </ul>
        @if (next().expired.length) {
          <p>
            Contract over: <strong>{{ expired() }}</strong>. They stay in your squad, shown as gone,
            until you give them a new contract or remove them.
          </p>
        }
        <p>Everyone who stays keeps their places in your lineups. You can undo this right after.</p>
      </div>
      <div class="confirm-actions">
        <button type="button" class="btn" (click)="sheet.close()">Cancel</button>
        <button type="submit" class="btn primary" autofocus>Start {{ label }}</button>
      </div>
    </form>
  </dialog>`,
})
export class NextSeason {
  private readonly store = inject(PlanStore);
  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  readonly closed = output<void>();

  private readonly from = this.store.save();
  protected readonly label = this.store.seasonText(this.from.currentSeason + 1);
  protected readonly next = computed(() => nextSeason(this.store.save()));
  protected readonly lines = computed(() => {
    const { turn, listed } = this.next();
    return [
      ...turnLines(turn, ['player', 'players']),
      ...namesLine('Still transfer listed, so they stay: ', listed),
    ];
  });
  protected readonly expired = computed(() =>
    this.next()
      .expired.map((p) => p.name)
      .join(', '),
  );

  constructor() {
    afterNextRender(() => this.sheet().nativeElement.showModal());
    // Another tab can have started the season, or closed this save, in the meantime.
    effect(() => {
      const { id, currentSeason } = this.store.save();
      if (id === this.from.id && currentSeason === this.from.currentSeason) return;
      this.sheet().nativeElement.close();
    });
  }

  protected start(): void {
    const { save, turn } = this.next();
    // Closes first: that puts the focus back on the button.
    this.sheet().nativeElement.close();
    this.store.startSeason(
      save,
      turn.gone.map((p) => p.id),
    );
  }
}
