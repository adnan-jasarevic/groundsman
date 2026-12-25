import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { releaseDate, releasesSince } from './changelog';
import { ReleaseChanges } from './release-changes';
import { WhatsNewStore } from './whats-new-store';

/** Greets someone after an update with what changed since they were last here. */
@Component({
  selector: 'app-whats-new-window',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ReleaseChanges],
  host: { '(pointerdown)': 'onPress($event)', '(click)': 'onClick($event)' },
  template: `<dialog
    #sheet
    class="confirm news"
    aria-labelledby="news-title"
    (close)="store.close()"
  >
    @if (store.open()) {
      <div class="news-sheet">
        <header>
          <h2 id="news-title" tabindex="-1">What's new</h2>
          @if (store.since() && releases().length > 1) {
            <p>{{ releases().length }} updates since you were last here.</p>
          }
        </header>
        <div class="news-list" role="region" aria-labelledby="news-title" tabindex="0">
          @for (r of releases(); track r.version) {
            <section class="help-section">
              <h3>
                Version {{ r.version }} <small>{{ date(r.date) }}</small>
              </h3>
              <app-release-changes [release]="r" />
            </section>
          }
        </div>
        <footer>
          <a class="btn" routerLink="/guide/versions" (click)="store.close()">Version history</a>
          <button type="button" class="btn primary" (click)="store.close()">Got it</button>
        </footer>
      </div>
    }
  </dialog>`,
  styleUrl: './whats-new-window.css',
})
export class WhatsNewWindow {
  protected readonly store = inject(WhatsNewStore);
  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  protected readonly releases = computed(() => releasesSince(this.store.since()));
  protected readonly date = releaseDate;
  /** Whether the last press began beside the window. */
  private outside = false;

  constructor() {
    this.store.show();
    // After the text is in place, so that the title is there to take the focus.
    afterRenderEffect(() => {
      const dialog = this.sheet().nativeElement;
      if (!this.store.open()) {
        if (dialog.open) dialog.close();
      } else if (!dialog.open) {
        dialog.showModal();
        // Reading starts at the title, and Enter doesn't close what hasn't been read.
        dialog.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
      }
    });
  }

  protected onPress(event: Event): void {
    this.outside = event.target === this.sheet().nativeElement;
  }

  /** Only a press that starts and ends beside the window closes it, not one that selects text and slips out. */
  protected onClick(event: Event): void {
    if (this.outside && event.target === this.sheet().nativeElement) this.store.close();
  }
}
