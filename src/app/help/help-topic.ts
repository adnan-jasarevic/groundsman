import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from '../ui/icon';
import { HelpTopic } from './help-content';

/** One topic's sections. The panel and the guide both use it, so they always say the same. */
@Component({
  selector: 'app-help-topic',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'help-topic' },
  template: `
    @for (section of topic().sections; track section.heading) {
      <section class="help-section">
        <h3>{{ section.heading }}</h3>
        @for (p of section.text ?? []; track $index) {
          <p>{{ p }}</p>
        }
        @if (section.steps; as steps) {
          <ol class="help-steps">
            @for (s of steps; track $index) {
              <li>{{ s }}</li>
            }
          </ol>
        }
        @if (section.points; as points) {
          <ul class="help-points">
            @for (s of points; track $index) {
              <li>{{ s }}</li>
            }
          </ul>
        }
        @if (section.key; as key) {
          <dl class="help-key">
            @for (k of key; track k.term) {
              <div>
                <dt>
                  <span class="hk-mark" [attr.data-mark]="k.mark" aria-hidden="true">
                    @switch (k.mark) {
                      @case ('familiarity') {
                        <i></i><i></i><i></i><i></i>
                      }
                      @case ('target') {
                        <app-icon name="target" [size]="14" />
                      }
                      @default {
                        {{ k.sample }}
                      }
                    }
                  </span>
                  {{ k.term }}
                </dt>
                <dd>{{ k.text }}</dd>
              </div>
            }
          </dl>
        }
      </section>
    }
  `,
})
export class HelpTopicBody {
  readonly topic = input.required<HelpTopic>();
}
