import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatStars } from '../domain/models';

/**
 * A rating out of five drawn as stars, with FM's figure beside it. The part of
 * a range that isn't certain is only outlined. 0 is a rating FM never gives:
 * the export had none, so it says so.
 */
@Component({
  selector: 'app-stars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (value() > 0) {
      <span class="stars" aria-hidden="true">
        <i class="off"></i>
        <i class="on" [style.clip-path]="part(0, value())"></i>
        @if (top() > value()) {
          <i class="perhaps" [style.clip-path]="part(value(), top())"></i>
          <i class="edge" [style.clip-path]="part(value(), top())"></i>
        }
      </span>
      <span class="fig" aria-hidden="true">{{ figure() }}</span>
    } @else {
      <span class="unknown" aria-hidden="true">Unknown</span>
    }
    <span class="sr-only">{{ spoken() }}</span>
  `,
  styles: `
    :host {
      --size: var(--star-size, 14px);
      /* Two of the same star: solid, and just its edge. */
      --solid: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M10 1.700l2.550 5.350 5.850.750-4.300 4.050 1.100 5.800L10 14.800l-5.200 2.850 1.100-5.800L1.600 7.800l5.850-.75z'/%3E%3C/svg%3E");
      --edge: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M10 2.900l2.100 4.500 4.900.650-3.600 3.400.900 4.850L10 13.900l-4.300 2.400.9-4.850L3 8.050l4.900-.65z' fill='none' stroke='%23000' stroke-width='1.600' stroke-linejoin='round'/%3E%3C/svg%3E");
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
    }
    .stars {
      position: relative;
      flex: none;
      width: calc(var(--size) * 5);
      height: var(--size);
    }
    i {
      position: absolute;
      inset: 0;
      background: var(--star);
      mask: var(--solid) 0 0 / var(--size) var(--size) repeat-x;
    }
    .off {
      background: var(--star-off);
    }
    .perhaps {
      opacity: 0.2;
    }
    .edge {
      mask-image: var(--edge);
    }
    .fig {
      font-size: 12.5px;
    }
    .unknown {
      font-size: 12.5px;
      color: var(--chalk-3);
    }
  `,
})
export class Stars {
  /** What it rates, for screen readers: "Ability" or "Potential". */
  readonly label = input.required<string>();
  readonly value = input.required<number>();
  /** The high end when FM gives a range. */
  readonly max = input<number | null | undefined>(null);

  protected readonly top = computed(() => Math.max(this.value(), this.max() ?? 0));
  protected readonly figure = computed(() => formatStars(this.value(), this.top()));
  protected readonly spoken = computed(() => {
    const said = this.value() > 0 ? this.figure().replace('–', ' to ') : 'unknown';
    return `${this.label()} ${said}`;
  });

  /** Cuts the row of stars down to those from one rating to another. */
  protected part(from: number, to: number): string {
    return `inset(0 ${100 - to * 20}% 0 ${from * 20}%)`;
  }
}
