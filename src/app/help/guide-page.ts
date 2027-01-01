import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { version } from '../../../package.json';
import { FeedbackStore } from '../feedback/feedback-store';
import { GUIDE } from './help-content';
import { HelpTopicBody } from './help-topic';
import { TutorialList } from '../tutorial/tutorial-list';

/** Every topic on one page: what each screen does, the planning rules and the import steps. */
@Component({
  selector: 'app-guide-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, HelpTopicBody, TutorialList],
  template: `<div class="guide">
    <header class="topbar">
      <h1>Guide</h1>
      <button
        type="button"
        class="btn"
        aria-haspopup="dialog"
        (click)="feedback.open($event.currentTarget)"
      >
        Send feedback
      </button>
    </header>
    <div class="guide-layout">
      <nav class="guide-toc" aria-labelledby="guide-toc-title">
        <h2 id="guide-toc-title">Contents</h2>
        <ol>
          <li><a href="#tutorial" (click)="jump($event, 'tutorial')">Tutorial</a></li>
          @for (t of topics; track t.id) {
            <li>
              <a [href]="'#' + t.id" (click)="jump($event, t.id)">{{ t.title }}</a>
            </li>
          }
        </ol>
      </nav>
      <div class="guide-text">
        <article class="guide-topic" id="tutorial" tabindex="-1" aria-labelledby="tutorial-heading">
          <h2 id="tutorial-heading">Tutorial</h2>
          <p class="guide-lead">
            A walk round the real screens in short steps, on a made-up squad. Your own saves aren’t
            touched, and you can leave at any point.
          </p>
          <app-tutorial-list />
        </article>
        @for (t of topics; track t.id) {
          <article
            class="guide-topic"
            [id]="t.id"
            tabindex="-1"
            [attr.aria-labelledby]="t.id + '-title'"
          >
            <h2 [id]="t.id + '-title'">{{ t.title }}</h2>
            <p class="guide-lead">{{ t.lead }}</p>
            <app-help-topic [topic]="t" />
          </article>
        }
        <p>
          Found a problem, or have an idea?
          <button
            type="button"
            class="text-btn"
            aria-haspopup="dialog"
            (click)="feedback.open($event.currentTarget)"
          >
            Send feedback
          </button>
          writes a message for you to pass on. You don’t need a GitHub account.
        </p>
        <p class="guide-note">
          Groundsman is an unofficial fan project. It is not affiliated with or endorsed by Sports
          Interactive or SEGA.
          <span
            >Version {{ version }}
            <a class="text-btn" routerLink="/guide/versions">Version history</a>
            <a class="text-btn" routerLink="/guide/privacy">Privacy</a></span
          >
        </p>
      </div>
    </div>
  </div>`,
})
export class GuidePage {
  protected readonly feedback = inject(FeedbackStore);
  protected readonly topics = GUIDE;
  protected readonly version = version;

  /** Jump within the page and move focus there, without leaving the route. */
  protected jump(event: Event, id: string): void {
    event.preventDefault();
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: 'start' });
    el.focus({ preventScroll: true });
    history.replaceState(history.state, '', `${location.pathname}#${id}`);
  }
}
