import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { version } from '../../../package.json';
import { GUIDE } from './help-content';
import { HelpTopicBody } from './help-topic';

/** Every topic on one page: what each screen does, the planning rules and the import steps. */
@Component({
  selector: 'app-guide-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, HelpTopicBody],
  template: `<div class="guide">
    <header class="topbar">
      <h1>Guide</h1>
    </header>
    <div class="guide-layout">
      <nav class="guide-toc" aria-labelledby="guide-toc-title">
        <h2 id="guide-toc-title">Contents</h2>
        <ol>
          @for (t of topics; track t.id) {
            <li>
              <a [href]="'#' + t.id" (click)="jump($event, t.id)">{{ t.title }}</a>
            </li>
          }
        </ol>
      </nav>
      <div class="guide-text">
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
        <p class="guide-note">
          Groundsman is an unofficial fan project. It is not affiliated with or endorsed by Sports
          Interactive or SEGA.
          <span
            >Version {{ version }}
            <a class="text-btn" routerLink="/guide/versions">Version history</a></span
          >
        </p>
      </div>
    </div>
  </div>`,
})
export class GuidePage {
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
