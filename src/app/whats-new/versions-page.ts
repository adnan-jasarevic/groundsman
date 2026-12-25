import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { releaseDate, RELEASES } from './changelog';
import { ReleaseChanges } from './release-changes';

/** What changed in every version, newest first. Part of the guide. */
@Component({
  selector: 'app-versions-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ReleaseChanges],
  template: `<div class="guide">
    <header class="topbar">
      <h1>Version history</h1>
      <a class="btn" routerLink="/guide">Back to the guide</a>
    </header>
    <div class="versions">
      @for (r of releases; track r.version) {
        <article class="guide-topic" [attr.aria-labelledby]="'v' + r.version">
          <h2 [id]="'v' + r.version">{{ r.version }}</h2>
          <p class="date">{{ date(r.date) }}</p>
          <app-release-changes [release]="r" />
        </article>
      }
    </div>
  </div>`,
  styleUrl: './versions-page.css',
})
export class VersionsPage {
  protected readonly releases = RELEASES;
  protected readonly date = releaseDate;
}
