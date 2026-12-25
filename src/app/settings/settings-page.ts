import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from '@angular/core';
import { HelpButton } from '../help/help-button';
import { Look, ThemeId, THEMES, ThemeStore } from '../state/theme';
import { ThemePreview } from './theme-preview';

/** Something to choose under a theme, stored and written on the page by its id. */
interface Choice {
  id: keyof Look;
  name: string;
  options: { id: string; name: string }[];
}

const PER = [
  { id: 'one', name: '1 per position' },
  { id: 'each', name: '1 per player' },
];
const LETTERING = [
  { id: 'hand', name: 'Handwritten' },
  { id: 'plain', name: 'Plain' },
];

@Component({
  selector: 'app-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HelpButton, ThemePreview],
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.css',
  // Also styles the previews inside, for hover and focus on the whole card.
  encapsulation: ViewEncapsulation.None,
  host: { class: 'page' },
})
export class SettingsPage {
  protected readonly themes = inject(ThemeStore);
  protected readonly all = THEMES;
  protected readonly boardChoices: Choice[] = [
    { id: 'magnets', name: 'Magnets', options: PER },
    { id: 'pitchLettering', name: 'Pitch lettering', options: LETTERING },
    { id: 'lettering', name: 'Other lettering', options: LETTERING },
  ];
  protected readonly pitchChoices: Choice[] = [
    { id: 'shirts', name: 'Shirts', options: [...PER, { id: 'text', name: 'Text only' }] },
    {
      id: 'mow',
      name: 'Mow',
      options: [
        { id: 'stripes', name: 'Stripes' },
        { id: 'checks', name: 'Checks' },
      ],
    },
  ];

  protected tryOut(theme: ThemeId, choice: keyof Look, option: string): void {
    this.themes.tryOut(theme, { [choice]: option });
  }
}
