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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Icon, IconName } from '../ui/icon';
import { Sync } from './sync';

/** Signing in, and how syncing is going. On the Saves screen. */
@Component({
  selector: 'app-sync-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink],
  templateUrl: './sync-panel.html',
})
export class SyncPanel {
  protected readonly sync = inject(Sync);
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('accountDialog');

  protected readonly error = signal('');
  protected readonly working = signal(false);
  protected readonly asking = signal(false);

  protected readonly state = computed<{ icon: IconName; text: string; stale?: boolean }>(() => {
    switch (this.sync.problem()) {
      case 'offline':
        return { icon: 'clock', text: 'No connection', stale: true };
      case 'unavailable':
        return { icon: 'clock', text: 'Can’t sync right now', stale: true };
      case 'not-stored':
        return { icon: 'alert', text: 'Syncing is paused', stale: true };
    }
    if (this.sync.busy()) return { icon: 'refresh', text: 'Syncing…' };
    if (this.sync.saveProblems().size)
      return { icon: 'alert', text: 'Not all synced', stale: true };
    return this.sync.syncedAt() === null
      ? { icon: 'refresh', text: 'Not synced yet' }
      : { icon: 'check', text: 'Up to date' };
  });

  protected readonly detail = computed(() => {
    switch (this.sync.problem()) {
      case 'offline':
        return 'Your changes are safe in this browser and sync when you’re back online.';
      case 'unavailable':
        return 'Your changes are safe in this browser. Groundsman keeps trying.';
      case 'not-stored':
        return 'This browser isn’t storing your changes, so they can’t be synced either.';
      default:
        return this.sync.saveProblems().size
          ? 'The list says which save it is and why.'
          : 'Changes reach your other devices by themselves.';
    }
  });

  constructor() {
    const router = inject(Router);
    const outcome = inject(ActivatedRoute).snapshot.queryParamMap.get('signin');
    if (outcome === 'failed') this.error.set('Signing in didn’t work. Try it again.');
    // So a reload or a bookmark doesn't say it again.
    if (outcome) void router.navigate([], { queryParams: {}, replaceUrl: true });
    void this.sync.check();
  }

  protected async signOut(): Promise<void> {
    this.error.set('');
    this.working.set(true);
    const done = await this.sync.signOut();
    this.working.set(false);
    if (!done) this.error.set('Signing out needs a connection. Try again in a moment.');
    else this.focusHeading();
  }

  protected askDelete(): void {
    this.error.set('');
    this.asking.set(true);
    // Open once the contents render, so focus lands on a button.
    afterNextRender(() => this.dialog().nativeElement.showModal(), { injector: this.injector });
  }

  protected async deleteAccount(): Promise<void> {
    if (this.working()) return;
    this.working.set(true);
    const done = await this.sync.removeAccount();
    this.working.set(false);
    if (!done) this.error.set('Your account couldn’t be deleted. Try again in a moment.');
    this.close();
    if (done) this.focusHeading();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  private focusHeading(): void {
    afterNextRender(() => document.querySelector<HTMLElement>('#sync-heading')?.focus(), {
      injector: this.injector,
    });
  }
}
