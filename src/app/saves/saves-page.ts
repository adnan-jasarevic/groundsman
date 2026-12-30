import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { formatDate } from '../domain/models';
import { HelpButton } from '../help/help-button';
import {
  BackupEntry,
  BackupError,
  downloadBackup,
  lastBackupText,
  parseBackup,
  placeRestored,
} from '../state/backup';
import { PlanStore } from '../state/plan-store';
import { SaveLibrary, SaveSummary } from '../state/save-library';
import { SaveProblem, Sync } from '../sync/sync';
import { SyncPanel } from '../sync/sync-panel';
import { COMING_SOON } from '../ui/coming-soon';
import { Icon } from '../ui/icon';

const MAX_BACKUP_BYTES = 20_000_000;

const SYNC_PROBLEM: Record<SaveProblem, string> = {
  'save-too-big': 'Not synced: this save is too big for an account.',
  'account-full': 'Not synced: your account is full. Delete a save you no longer need everywhere.',
  refused: 'Not synced: something in this save can’t be read. Back it up, then restore that file.',
  newer: 'Not synced: a newer Groundsman changed it on another device. Reload the page.',
  'browser-full': 'Not synced: this browser has no room for it.',
};

@Component({
  selector: 'app-saves-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink, HelpButton, SyncPanel],
  templateUrl: './saves-page.html',
  host: { class: 'page' },
})
export class SavesPage {
  protected readonly store = inject(PlanStore);
  protected readonly library = inject(SaveLibrary);
  protected readonly sync = inject(Sync);
  protected readonly comingSoon = COMING_SOON;
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  protected readonly renamingId = signal<string | null>(null);
  protected readonly draftName = signal('');

  protected readonly deleting = signal<SaveSummary | null>(null);
  protected readonly confirmText = signal('');
  protected readonly backedUpFirst = signal(false);
  /** For a synced save: off this device only, or out of the account too. Null for one that isn't. */
  protected readonly deleteFrom = signal<'here' | 'everywhere' | null>(null);
  protected readonly removing = signal(false);
  protected readonly deleteError = signal('');
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('deleteDialog');

  /** Outcome of the last restore or delete, read out politely. */
  protected readonly status = signal('');
  protected readonly restoreError = signal('');

  protected readonly backupAge = computed(() => lastBackupText(this.library.lastBackup()));
  protected readonly backupStale = this.library.backupDue;

  protected readonly size = computed(() => {
    const kb = this.library.bytes() / 1024;
    return kb < 1000 ? `${Math.max(1, Math.round(kb))} KB` : `${(kb / 1024).toFixed(1)} MB`;
  });

  protected readonly whereStored = computed(() => {
    if (this.sync.signedIn()) return ' and are in your account too.';
    if (this.sync.leftAccount())
      return ". While you're signed out, changes don't reach your account.";
    return ' and nowhere else.';
  });

  protected readonly canDelete = computed(() => {
    const save = this.deleting();
    // It stays in the account, so there is nothing to guard.
    if (save && this.deleteFrom() === 'here') return true;
    // Spaces show as one on screen, so that's what gets typed.
    const words = (text: string) => text.trim().replace(/\s+/g, ' ');
    return !!save && words(this.confirmText()) === words(save.name);
  });

  protected details(s: SaveSummary): string {
    const club = s.name !== s.club ? `${s.club} · ` : '';
    const players = `${s.players} ${s.players === 1 ? 'player' : 'players'}`;
    return `${club}${s.game} · ${players} · data as of ${s.dataAsOf ? formatDate(s.dataAsOf) : 'unknown'}`;
  }

  protected syncProblem(s: SaveSummary): string {
    const problem = this.sync.signedIn() && this.sync.saveProblems().get(s.id);
    return problem ? SYNC_PROBLEM[problem] : '';
  }

  protected isOpen(s: SaveSummary): boolean {
    return this.store.hasSave() && this.store.save().id === s.id;
  }

  protected openSave(s: SaveSummary): void {
    this.store.switchTo(s.id);
    void this.router.navigate(['/depth-chart']);
  }

  protected startRename(s: SaveSummary): void {
    this.renamingId.set(s.id);
    this.draftName.set(s.name);
    this.afterRender(() => document.querySelector<HTMLInputElement>('.rename-input')?.select());
  }

  protected finishRename(s: SaveSummary): void {
    const name = this.draftName().trim();
    if (!name) return;
    if (name !== s.name) {
      this.store.rename(s.id, name);
      this.status.set(`Renamed to ${name}`);
    }
    this.renamingId.set(null);
    this.refocus(s.id, 'rename');
  }

  protected cancelRename(s: SaveSummary): void {
    this.renamingId.set(null);
    this.refocus(s.id, 'rename');
  }

  protected backupAll(): void {
    const entries = this.store.entries();
    if (!entries.length) return;
    downloadBackup(entries, null);
    this.library.markBackedUp();
    this.status.set(
      `Backup file saved with ${entries.length} ${entries.length === 1 ? 'save' : 'saves'}`,
    );
  }

  protected backupOne(s: SaveSummary): void {
    const entries = this.entryOf(s.id);
    if (!entries.length) return;
    downloadBackup(entries, s.name);
    // With no other save this is a backup of everything.
    if (this.library.saves().length === 1) this.library.markBackedUp();
    this.status.set(`Backup file saved for ${s.name}`);
    if (this.deleting()?.id === s.id) this.backedUpFirst.set(true);
  }

  protected async onRestoreFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.status.set('');
    this.restoreError.set('');
    if (file.size > MAX_BACKUP_BYTES) {
      this.restoreError.set('That file is too big to be a Groundsman backup.');
      return;
    }
    let entries: BackupEntry[];
    try {
      entries = parseBackup(await file.text());
    } catch (e) {
      this.restoreError.set(
        e instanceof BackupError
          ? e.message
          : "That file couldn't be opened. Try choosing it again.",
      );
      return;
    }
    const placed = placeRestored(entries, this.library.saves());
    const stored = this.library.add(placed);
    if (!this.store.hasSave() || this.store.save().sample) this.store.switchTo(placed[0].save.id);
    const names = placed.map((e) => e.save.name).join(', ');
    const n = `${placed.length} ${placed.length === 1 ? 'save' : 'saves'}`;
    const repaired = entries.some((e) => e.repaired)
      ? ". Some details in the file couldn't be read and were left out"
      : '';
    if (stored) this.status.set(`Restored ${n}: ${names}${repaired}`);
    else
      this.restoreError.set(
        `Restored ${n}, but this browser wouldn't store them. They're gone when you close the tab.`,
      );
  }

  protected askDelete(s: SaveSummary): void {
    this.deleting.set(s);
    this.confirmText.set('');
    this.backedUpFirst.set(false);
    this.deleteFrom.set(this.sync.inAccount(s.id) ? 'here' : null);
    this.deleteError.set('');
    // Open once the contents render, so focus lands in the name box.
    this.afterRender(() => this.dialog().nativeElement.showModal());
  }

  protected async confirmDelete(): Promise<void> {
    const save = this.deleting();
    if (!save || !this.canDelete() || this.removing()) return;
    if (this.deleteFrom() === 'here') {
      this.deleteError.set('');
      this.removing.set(true);
      const removed = await this.sync.removeHere(save.id);
      this.removing.set(false);
      if (!removed) {
        this.deleteError.set(
          'Your latest changes to this save aren’t in your account yet, so removing it would lose them. Check your connection and try again.',
        );
        return;
      }
      this.status.set(`Removed ${save.name} from this device. It’s still in your account`);
    } else {
      if (this.sync.signedIn()) this.sync.removeEverywhere(save.id);
      else this.store.deleteSave(save.id);
      this.status.set(`Deleted ${save.name}`);
    }
    this.dialog().nativeElement.close();
  }

  protected closeDialog(): void {
    this.dialog().nativeElement.close();
  }

  protected onDialogClosed(): void {
    const save = this.deleting();
    this.deleting.set(null);
    this.confirmText.set('');
    // Back to the row's Delete button, or to the list when the save is gone.
    if (save && this.library.saves().some((s) => s.id === save.id)) this.refocus(save.id, 'delete');
    else this.afterRender(() => document.querySelector<HTMLElement>('#saves-heading')?.focus());
  }

  private entryOf(id: string): BackupEntry[] {
    // The open save comes from memory: storage may have refused its latest changes.
    if (this.store.hasSave() && id === this.store.save().id) return [this.store.entry()];
    const entry = this.library.entry(id);
    return entry ? [entry] : [];
  }

  private refocus(id: string, action: string): void {
    this.afterRender(() =>
      document
        .querySelector<HTMLElement>(`[data-save="${CSS.escape(id)}"] [data-action="${action}"]`)
        ?.focus(),
    );
  }

  private afterRender(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }
}
