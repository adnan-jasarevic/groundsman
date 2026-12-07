import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Icon } from '../ui/icon';
import { SCREEN_HELP } from './help-content';
import { HelpStore } from './help-store';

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
  protected readonly title = computed(() => SCREEN_HELP[this.topic()]?.title ?? 'this screen');
}
