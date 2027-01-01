import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { ThemeStore } from '../state/theme';
import { Icon } from '../ui/icon';
import { APP_VERSION } from '../whats-new/whats-new-store';
import { browserName } from './browser-name';
import { Detail, FeedbackKind, feedbackText, githubIssue, KIND_NAME } from './feedback-message';
import { FeedbackStore } from './feedback-store';

const ASK: Record<FeedbackKind, { label: string; hint: string; empty: string }> = {
  problem: {
    label: 'What went wrong?',
    hint: 'Say what you did, what you expected and what happened instead.',
    empty: 'Write what went wrong first.',
  },
  idea: {
    label: 'What’s your idea?',
    hint: 'Say what you’d like to do, and how you get by without it now.',
    empty: 'Write your idea first.',
  },
};

/** Writes a message for the tester to pass on. Nothing is sent from here, and it never reads the save. */
@Component({
  selector: 'app-feedback-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './feedback-dialog.html',
  styleUrl: './feedback-dialog.css',
})
export class FeedbackDialog {
  protected readonly feedback = inject(FeedbackStore);
  private readonly themes = inject(ThemeStore);
  private readonly version = inject(APP_VERSION);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly win = inject(DOCUMENT).defaultView!;

  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private readonly box = viewChild.required<ElementRef<HTMLTextAreaElement>>('box');
  private readonly copyBox = viewChild<ElementRef<HTMLTextAreaElement>>('copyBox');

  protected readonly kinds = Object.entries(KIND_NAME) as [FeedbackKind, string][];
  protected readonly kind = signal<FeedbackKind>('problem');
  /** Stays when the dialog is closed, in case that was by accident. */
  protected readonly text = signal('');
  protected readonly withDetails = signal(true);
  protected readonly ask = computed(() => ASK[this.kind()]);

  /** As they were when the dialog opened, so what is shown is what goes along. */
  protected readonly details = computed<Detail[]>(() =>
    this.feedback.isOpen() ? untracked(() => this.readDetails()) : [],
  );
  private readonly included = computed(() => (this.withDetails() ? this.details() : []));
  protected readonly message = computed(() =>
    feedbackText(this.kind(), this.text(), this.included()),
  );
  protected readonly issue = computed(() => githubIssue(this.kind(), this.text(), this.included()));

  protected readonly missing = signal(false);
  protected readonly status = signal<'' | 'copied' | 'refused' | 'github'>('');
  /** The text as it was copied, and as it was last taken to GitHub. */
  private copied = '';
  private readonly onGitHub = signal('');
  protected readonly canClear = computed(() => !!this.text() && this.text() === this.onGitHub());

  constructor() {
    // The browser's Back closes it, as with the help.
    this.router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationStart) this.feedback.close();
    });
    afterRenderEffect(() => {
      const dialog = this.sheet().nativeElement;
      if (!this.feedback.isOpen()) {
        if (dialog.open) dialog.close();
      } else if (!dialog.open) {
        dialog.showModal();
        // Not the text box, which would bring up a phone's keyboard over the rest.
        dialog.querySelector<HTMLElement>('input:checked')?.focus({ preventScroll: true });
      }
    });
  }

  protected write(text: string): void {
    this.text.set(text);
    this.missing.set(false);
    this.status.set('');
  }

  protected async copy(): Promise<void> {
    if (!this.hasText()) return;
    const text = this.text();
    try {
      await this.win.navigator.clipboard.writeText(this.message());
      this.copied = text;
      this.status.set('copied');
    } catch {
      this.status.set('refused');
      afterNextRender(() => this.copyBox()?.nativeElement.select(), { injector: this.injector });
    }
  }

  /** A real link, which browsers don't block. Whether the issue was posted can't be known, so the text stays. */
  protected openGitHub(event: Event): void {
    if (!this.hasText()) {
      event.preventDefault();
      return;
    }
    this.onGitHub.set(this.text());
    this.status.set('github');
  }

  protected clear(): void {
    this.write('');
    this.box().nativeElement.focus();
  }

  protected onClose(): void {
    // Only text that is on the clipboard as it stands here. Anything typed since is kept.
    if (this.copied === this.text()) this.text.set('');
    this.copied = '';
    this.missing.set(false);
    this.status.set('');
    this.feedback.close();
    // Not before: while the dialog is open, nothing behind it can take the focus.
    this.feedback.returnFocus();
  }

  private hasText(): boolean {
    if (this.text().trim()) return true;
    this.missing.set(true);
    this.box().nativeElement.focus();
    return false;
  }

  /** Nothing here may come from the save, and the screen's name is the route's own title. */
  private readDetails(): Detail[] {
    const { innerWidth, innerHeight, navigator } = this.win;
    let route = this.router.routerState.snapshot.root;
    while (route.firstChild) route = route.firstChild;
    return [
      { name: 'Version', value: this.version },
      { name: 'Screen', value: route.title?.split(' · ')[0] ?? 'Unknown' },
      { name: 'Browser', value: browserName(navigator.userAgent, navigator.maxTouchPoints) },
      { name: 'Window', value: `${innerWidth} × ${innerHeight}` },
      { name: 'Theme', value: this.themes.theme().name },
    ];
  }
}
