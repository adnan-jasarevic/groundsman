import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from '@angular/core';
import { FeedbackStore } from '../feedback/feedback-store';
import { HelpButton } from '../help/help-button';
import { Leavers, Look, Theme, ThemeId, THEMES, ThemeStore } from '../state/theme';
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
  protected readonly feedback = inject(FeedbackStore);
  protected readonly all = THEMES;
  protected readonly leavers: { id: Leavers; name: string }[] = [
    { id: 'grey', name: 'Greyed out' },
    { id: 'hidden', name: 'Hidden' },
  ];
  private readonly boardChoices: Choice[] = [
    { id: 'magnets', name: 'Magnets', options: PER },
    {
      id: 'cover',
      name: 'Cover',
      options: [
        { id: 'beside', name: 'Beside starter' },
        { id: 'under', name: 'Under starter' },
      ],
    },
    { id: 'pitchLettering', name: 'Pitch lettering', options: LETTERING },
    { id: 'lettering', name: 'Other lettering', options: LETTERING },
  ];
  private readonly pitchChoices: Choice[] = [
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

  /** The choices of a theme. Cover can only be moved when it has magnets of its own. */
  protected choices(theme: Theme): Choice[] {
    if (!theme.board) return this.pitchChoices;
    const each = this.themes.look().magnets === 'each';
    return this.boardChoices.filter((c) => c.id !== 'cover' || each);
  }

  protected tryOut(theme: ThemeId, choice: keyof Look, option: string): void {
    this.themes.tryOut(theme, { [choice]: option });
  }
}
