import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { HelpPanel } from './help/help-panel';
import { HelpStore } from './help/help-store';
import { PlayerEditor } from './players/player-editor';
import { SaveSwitcher } from './saves/save-switcher';
import { lastBackupText } from './state/backup';
import { PlanStore } from './state/plan-store';
import { SaveLibrary } from './state/save-library';
import { COMING_SOON } from './ui/coming-soon';
import { Icon } from './ui/icon';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, SaveSwitcher, PlayerEditor, HelpPanel],
  templateUrl: './app.html',
})
export class App {
  protected readonly store = inject(PlanStore);
  protected readonly library = inject(SaveLibrary);
  protected readonly help = inject(HelpStore);
  protected readonly comingSoon = COMING_SOON;

  protected backupText(): string {
    return lastBackupText(this.library.lastBackup());
  }

  protected importDate(iso: string): string {
    return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
}
