import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { PlanStore } from '../state/plan-store';
import { Icon } from '../ui/icon';
import { ReloadNotice } from '../ui/reload-notice';
import { LineupPanel } from './lineup-panel';

/**
 * Opens the formation's lineups. A plain button until there is a second one;
 * from then on it names the lineup on screen.
 */
@Component({
  selector: 'app-lineup-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, LineupPanel, ReloadNotice],
  host: {
    class: 'lineups',
    '[class.many]': 'store.lineupName()',
    '(document:click)': 'onDocumentClick($event)',
    '(keydown.escape)': 'close(true)',
    '(focusout)': 'onFocusOut($event)',
  },
  template: `
    <button
      type="button"
      class="lu-open"
      [class.btn]="!store.lineupName()"
      [class.ghost]="!store.lineupName()"
      [attr.aria-expanded]="open()"
      aria-controls="lineup-panel"
      [attr.aria-label]="store.lineupName() ? 'Lineup: ' + store.lineupName() : 'Lineups'"
      [title]="store.lineupName() || 'Keep several lineups for this formation'"
      (click)="open.set(!open())"
    >
      @if (store.lineupName(); as name) {
        <small>Lineup</small> <b>{{ name }}</b>
      } @else {
        <app-icon name="stack" class="lu-stack" /><span>Lineups</span>
      }
      <app-icon name="chevron" [size]="14" />
    </button>

    @defer (when open(); prefetch on idle) {
      @if (open()) {
        <app-lineup-panel (closed)="close(true)" />
      }
    } @error {
      @if (open()) {
        <app-reload-notice (dismissed)="close()" />
      }
    }
  `,
})
export class LineupMenu {
  protected readonly store = inject(PlanStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly open = signal(false);

  protected close(focusButton = false): void {
    if (!this.open()) return;
    this.open.set(false);
    if (focusButton) this.host.nativeElement.querySelector<HTMLElement>('.lu-open')?.focus();
  }

  /** The panel may have redrawn itself by now, so ask where the click went, not where it is. */
  protected onDocumentClick(event: MouseEvent): void {
    if (!event.composedPath().includes(this.host.nativeElement)) this.close();
  }

  /** Tabbing on past the end closes it, rather than leaving it open over the page. */
  protected onFocusOut(event: FocusEvent): void {
    const to = event.relatedTarget as Node | null;
    if (to && !this.host.nativeElement.contains(to)) this.close();
  }
}
