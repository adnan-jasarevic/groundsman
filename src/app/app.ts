import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MissingScreen } from './chunk-recovery';
import { HelpPanel } from './help/help-panel';
import { HelpStore } from './help/help-store';
import { PlayerEditor } from './players/player-editor';
import { SaveSwitcher } from './saves/save-switcher';
import { lastBackupText } from './state/backup';
import { OtherTabs } from './state/other-tabs';
import { ThemeBar } from './settings/theme-bar';
import { PlanStore } from './state/plan-store';
import { SaveLibrary } from './state/save-library';
import { COMING_SOON } from './ui/coming-soon';
import { Icon } from './ui/icon';
import { ReloadNotice } from './ui/reload-notice';
import { Tutorial } from './tutorial/tutorial';
import { TutorialStore } from './tutorial/tutorial-store';
import { WhatsNewStore } from './whats-new/whats-new-store';
import { WhatsNewWindow } from './whats-new/whats-new-window';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, SaveSwitcher, PlayerEditor, HelpPanel, ReloadNotice, ThemeBar, Tutorial, WhatsNewWindow],
  templateUrl: './app.html',
})
export class App {
  protected readonly store = inject(PlanStore);
  protected readonly library = inject(SaveLibrary);
  protected readonly help = inject(HelpStore);
  protected readonly tutorial = inject(TutorialStore);
  protected readonly missing = inject(MissingScreen);
  protected readonly whatsNew = inject(WhatsNewStore);
  protected readonly comingSoon = COMING_SOON;

  constructor() {
    inject(OtherTabs);
  }

  protected backupText(): string {
    return lastBackupText(this.library.lastBackup());
  }

  protected importDate(iso: string): string {
    if (!iso) return 'unknown';
    return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
}
