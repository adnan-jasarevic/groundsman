import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Icon } from '../ui/icon';
import { HelpStore } from './help-store';

/**
 * The topics' titles, here so that the help itself loads with its panel and not
 * with the app. The specs check them against the topics.
 */
const TITLES: Record<string, string> = {
  'depth-chart': 'Depth chart',
  squad: 'Squad',
  'season-timeline': 'Season timeline',
  shortlist: 'Shortlist',
  import: 'Import from FM',
  saves: 'Saves & backup',
  settings: 'Settings',
};

/** Opens the Help panel for one screen. Sits beside the screen's title. */
@Component({
  selector: 'app-help-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `<button
    type="button"
    class="help-btn"
    aria-haspopup="dialog"
    [attr.aria-label]="'Help: ' + title()"
    (click)="help.open(topic())"
  >
    <app-icon name="help" [size]="18" /><span class="help-btn-text">Help</span>
  </button>`,
})
export class HelpButton {
  readonly topic = input.required<string>();
  protected readonly help = inject(HelpStore);
  protected readonly title = computed(() => TITLES[this.topic()] ?? 'this screen');
}
