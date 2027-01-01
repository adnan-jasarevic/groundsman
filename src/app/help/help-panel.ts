import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { FeedbackStore } from '../feedback/feedback-store';
import { Icon } from '../ui/icon';
import { SCREEN_HELP } from './help-content';
import { HelpStore } from './help-store';
import { HelpTopicBody } from './help-topic';
import { PARTS } from '../tutorial/parts';
import { TutorialStore } from '../tutorial/tutorial-store';

/** Help for the current screen, in a sheet from the right like the player editor. */
@Component({
  selector: 'app-help-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, HelpTopicBody],
  template: `<dialog #sheet class="help" aria-labelledby="help-title" (close)="help.close()">
    @if (topic(); as t) {
      <div class="help-sheet">
        <header class="editor-head">
          <div>
            <p class="help-kicker">Help</p>
            <h2 id="help-title">{{ t.title }}</h2>
            <p>{{ t.lead }}</p>
          </div>
          <button type="button" class="icon-btn" (click)="help.close()" aria-label="Close help">
            <app-icon name="close" [size]="18" />
          </button>
        </header>
        <div class="help-body">
          <app-help-topic [topic]="t" />
        </div>
        <footer class="editor-foot">
          <a class="btn" routerLink="/guide" [fragment]="t.id" (click)="help.close()">
            Read the full guide<app-icon name="arrow" />
          </a>
          <button type="button" class="btn" (click)="play()">
            {{ part() ? 'Tutorial for this screen' : 'Play the tutorial' }}
          </button>
          <button type="button" class="text-btn" (click)="sendFeedback()">Send feedback</button>
        </footer>
      </div>
    }
  </dialog>`,
})
export class HelpPanel {
  protected readonly help = inject(HelpStore);
  protected readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  protected readonly topic = computed(() => {
    const id = this.help.topic();
    return id ? (SCREEN_HELP[id] ?? null) : null;
  });

  private readonly tutorial = inject(TutorialStore);
  private readonly feedback = inject(FeedbackStore);
  private readonly doc = inject(DOCUMENT);
  /** The part of the tutorial about this screen, if there is one yet. */
  protected readonly part = computed(() => PARTS.find((p) => p.screen === this.topic()?.id));

  protected play(): void {
    const part = this.part() ?? PARTS[0];
    this.help.close();
    this.tutorial.play({ part: part.id, returnTo: '.topbar .help-btn' });
  }

  /** This panel makes way, so the focus goes back to the button that opened it. */
  protected sendFeedback(): void {
    this.help.close();
    this.feedback.open(this.doc.querySelector('.topbar .help-btn'));
  }

  constructor() {
    // The help is about the screen it was opened on, so the browser's Back closes it.
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((e) => {
        if (e instanceof NavigationStart) this.help.close();
      });
    effect(() => {
      const dialog = this.sheet().nativeElement;
      if (this.topic()) {
        if (!dialog.open) dialog.showModal();
      } else if (dialog.open) {
        dialog.close();
      }
    });
  }
}
