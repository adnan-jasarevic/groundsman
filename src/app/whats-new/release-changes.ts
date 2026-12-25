import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Release } from './changelog';

/** What changed in one version, under a heading of the page's or window's own. */
@Component({
  selector: 'app-release-changes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (note of release().notes; track $index) {
      <p>{{ note }}</p>
    }
    @if (release().changes.length) {
      <ul>
        @for (change of release().changes; track $index) {
          <li>{{ change }}</li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 8px;
      font-size: 14.5px;
      line-height: 1.5;
      color: var(--chalk-2);
    }
    ul {
      display: grid;
      gap: 8px;
      padding-left: 18px;
      list-style: disc;
    }
    li,
    p {
      max-width: 68ch;
      overflow-wrap: anywhere;
    }
    li::marker {
      color: var(--chalk-3);
    }
  `,
})
export class ReleaseChanges {
  readonly release = input.required<Release>();
}
