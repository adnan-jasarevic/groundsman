import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Icon } from '../ui/icon';
import { PARTS } from './parts';
import { TutorialPart } from './steps';
import { TutorialStore } from './tutorial-store';

/** The Guide's list of what the tutorial covers, to play from here at any time. */
@Component({
  selector: 'app-tutorial-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `<ul>
    @for (part of parts; track part.id) {
      <li>
        <div>
          <h3>{{ part.title }}</h3>
          <p>{{ part.about }}</p>
          <p class="state">
            @if (place(part); as n) {
              You stopped at step {{ n }} of {{ part.steps.length }}
            } @else {
              {{ part.steps.length }} steps
              @if (played(part)) {
                <span><app-icon name="check" [size]="14" />Played</span>
              }
            }
          </p>
        </div>
        <div class="ways">
          @if (place(part)) {
            <button
              type="button"
              class="btn"
              [id]="'carry-on-' + part.id"
              (click)="carryOn(part)"
              [attr.aria-label]="'Carry on with ' + part.title"
            >
              Carry on
            </button>
          }
          <button
            type="button"
            class="btn"
            [id]="'play-' + part.id"
            (click)="play(part)"
            [attr.aria-label]="label(part) + ' ' + part.title"
          >
            {{ label(part) }}
          </button>
        </div>
      </li>
    }
  </ul>`,
  styles: `
    ul {
      margin-top: 12px;
      border-top: 1px solid var(--line);
    }
    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px 20px;
      padding: 14px 0;
      border-bottom: 1px solid var(--line);
    }
    li > div:first-child {
      flex: 1 1 300px;
    }
    h3 {
      font: 600 17px/1.2 var(--cond);
    }
    p {
      margin-top: 4px;
      color: var(--chalk-2);
    }
    .state {
      display: flex;
      gap: 12px;
      font-size: 13px;
      color: var(--chalk-3);
    }
    .state span {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .ways {
      display: flex;
      gap: 8px;
    }
    @media (max-width: 760px) {
      .btn {
        min-height: 44px;
      }
    }
  `,
})
export class TutorialList {
  private readonly tutorial = inject(TutorialStore);
  protected readonly parts = PARTS;

  /** The number of the step a part was left at, when there's something to carry on with. */
  protected place(part: TutorialPart): number {
    const { at } = this.tutorial.progress();
    return at?.part === part.id ? part.steps.findIndex((s) => s.id === at.step) + 1 : 0;
  }

  protected played(part: TutorialPart): boolean {
    return !!this.tutorial.progress().done?.includes(part.id);
  }

  protected label(part: TutorialPart): string {
    return this.place(part) ? 'Start over' : this.played(part) ? 'Play again' : 'Play';
  }

  protected play(part: TutorialPart): void {
    this.tutorial.play({ part: part.id, returnTo: `#play-${part.id}` });
  }

  protected carryOn(part: TutorialPart): void {
    const { at } = this.tutorial.progress();
    this.tutorial.play({ part: part.id, step: at?.step, returnTo: `#play-${part.id}` });
  }
}
