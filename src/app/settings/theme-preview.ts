import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from '@angular/core';
import { Look, lookOf, Theme } from '../state/theme';

interface PreviewPlayer {
  name: string;
  ability: string;
  pen: 'start' | 'cover' | 'target';
}

/** Three made-up positions, enough to show how a theme draws a lineup. */
const SPOTS: { at: 'top' | 'left' | 'right'; label: string; players: PreviewPlayer[] }[] = [
  {
    at: 'top',
    label: 'ST',
    players: [
      { name: 'Castellano', ability: '4.0', pen: 'start' },
      { name: 'Byrne', ability: '2.0', pen: 'cover' },
    ],
  },
  {
    at: 'left',
    label: 'DM',
    players: [
      { name: 'Moreau', ability: '3.5', pen: 'start' },
      { name: 'Ikeda', ability: '2.5', pen: 'cover' },
    ],
  },
  {
    at: 'right',
    label: 'DC',
    players: [
      { name: 'Varga', ability: '4.0', pen: 'start' },
      { name: 'Haddad', ability: '3.0', pen: 'target' },
    ],
  },
];

/** Pitch markings: painted on the turf with room for the names, or drawn by hand on a board. */
const RULED =
  'M7 7H313V163H7ZM7 85H20M128 85H192M300 85H313M96 7V44H112M224 7V44H208M112 163V128H208V163';
const DRAWN =
  'M6 7Q90 4 160 7T314 6M313 4Q316 90 313 166M315 163Q200 166 120 163T5 164M7 166Q4 80 7 4M7 86Q80 83 160 86T313 85M98 7Q96 24 98 40Q160 37 222 40Q225 22 222 6';

/**
 * A small lineup drawn in a theme. It carries the theme's attributes itself, so
 * it keeps that theme's colours and type whichever theme the app is in.
 */
@Component({
  selector: 'app-theme-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'tp',
    'aria-hidden': 'true',
    '[attr.data-theme]': 'theme().id',
    '[attr.data-board]': 'theme().board ? "" : null',
    '[attr.data-magnets]': 'shown().magnets',
    '[attr.data-cover]': 'shown().cover',
    '[attr.data-lettering]': 'shown().lettering',
    '[attr.data-pitch-lettering]': 'shown().pitchLettering',
    '[attr.data-shirts]': 'shown().shirts',
    '[attr.data-mow]': 'shown().mow',
  },
  styleUrl: './theme-preview.css',
  // It wears the attributes the themes go by, so its rules can't be scoped.
  encapsulation: ViewEncapsulation.None,
  template: `
    <span class="tp-bar"
      ><span class="tp-shape">4-2-3-1</span><span class="tp-ctl"></span
      ><span class="tp-ctl on"></span
    ></span>
    <span class="tp-pitch">
      <svg class="tp-lines" viewBox="0 0 320 170" preserveAspectRatio="none">
        <path [attr.d]="theme().board ? drawn : ruled" />
      </svg>
      @for (spot of spots; track spot.label) {
        <span class="tp-spot" [attr.data-at]="spot.at">
          @if (shown().magnets === 'one') {
            <span [class]="shown().shirts === 'text' ? 'tp-label' : 'tp-mag'">{{
              spot.label
            }}</span>
            @for (p of spot.players; track p.name) {
              <span class="tp-name" [attr.data-pen]="p.pen">{{ p.name }}</span>
            }
          } @else {
            @for (p of spot.players; track p.name) {
              <span class="tp-player" [attr.data-pen]="p.pen"
                ><span class="tp-mag">{{ p.ability }}</span
                ><span class="tp-name">{{ p.name }}</span></span
              >
            }
          }
        </span>
      }
    </span>
    @if (theme().board) {
      <span class="tp-tray"><span class="on"></span><span></span><span></span><span></span></span>
    }
  `,
})
export class ThemePreview {
  readonly theme = input.required<Theme>();
  readonly look = input.required<Look>();
  /** The choices this theme has a part in. */
  protected readonly shown = computed(() => lookOf(this.theme(), this.look()));

  protected readonly spots = SPOTS;
  protected readonly ruled = RULED;
  protected readonly drawn = DRAWN;
}
