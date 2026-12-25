import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { downloadBackup } from '../state/backup';
import { PlanStore } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { Icon } from './icon';

/**
 * Says why part of the app didn't open and offers a reload. Usually a new version came out while
 * the tab was open, and the files it still asks for are gone. It has to be in the main bundle:
 * a message that needs a file of its own could go missing the same way.
 */
@Component({
  selector: 'app-reload-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: {
    '(window:online)': 'online.set(true)',
    '(window:offline)': 'online.set(false)',
  },
  template: `<dialog
    #sheet
    class="confirm"
    aria-labelledby="reload-title"
    aria-describedby="reload-text"
    (close)="dismissed.emit()"
  >
    <form (submit)="$event.preventDefault(); reload()">
      @if (online()) {
        <h2 id="reload-title">Reload for the new version</h2>
        <p id="reload-text">
          This part of Groundsman couldn't load, most likely because a new version came out while
          this tab was open.
          @if (!library.problem()) {
            Your saves stay in this browser.
          }
        </p>
      } @else {
        <h2 id="reload-title">You're offline</h2>
        <p id="reload-text">
          This part of Groundsman hasn't loaded yet. Connect to the internet, then reload.
        </p>
      }

      @if (library.problem() && store.hasSave()) {
        <div class="confirm-backup">
          @if (backedUp()) {
            <p><app-icon name="check" />Backup file saved. Restore it after the reload.</p>
          } @else {
            <p>This browser isn't storing your changes, so a reload loses them.</p>
            <button type="button" class="btn" (click)="backUp()">
              <app-icon name="download" />{{
                several() ? 'Back up all saves' : 'Back up this save'
              }}
            </button>
          }
        </div>
      }

      <div class="confirm-actions">
        <button type="button" class="btn" (click)="sheet.close()">Not now</button>
        <button type="submit" class="btn primary" [disabled]="!online()">Reload</button>
      </div>
    </form>
  </dialog>`,
})
export class ReloadNotice {
  protected readonly store = inject(PlanStore);
  protected readonly library = inject(SaveLibrary);
  private readonly doc = inject(DOCUMENT);

  /** The address to open instead of the current one, when a whole screen didn't load. */
  readonly url = input<string | null>(null);
  readonly dismissed = output<void>();

  protected readonly online = signal(navigator.onLine);
  protected readonly backedUp = signal(false);
  protected readonly several = computed(() => this.library.saves().length > 1);
  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  constructor() {
    afterNextRender(() => this.sheet().nativeElement.showModal());
  }

  protected backUp(): void {
    // Changes to the other saves may be in this tab only, too.
    if (this.several()) downloadBackup(this.store.entries(), null);
    else downloadBackup([this.store.entry()], this.store.save().name);
    this.backedUp.set(true);
  }

  protected reload(): void {
    const url = this.url();
    if (url) this.doc.location.assign(url);
    else this.doc.location.reload();
  }
}
