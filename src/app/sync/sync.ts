import { computed, DestroyRef, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { isSafeId } from '../domain/lineups';
import { BackupEntry, BackupError, makeBackup, parseBackup } from '../state/backup';
import { allStored, padOpen } from '../state/browser-storage';
import { DEFAULT_TIERS, PlanStore } from '../state/plan-store';
import { SaveLibrary } from '../state/save-library';
import { newSaveId, StoredPlans } from '../state/save-storage';
import {
  deleteAccount,
  deleteRemote,
  download,
  endSession,
  fetchAccount,
  listRemote,
  RemoteSave,
  SyncError,
  upload,
} from './sync-api';
import {
  Agreed,
  deviceName,
  fingerprint,
  NO_SYNC,
  omit,
  readSyncState,
  SyncState,
  writeSyncState,
} from './sync-state';
import { SYNC_KEY, SyncStatus } from './sync-status';

/** After a change, long enough to take the next few along. */
const SETTLE = 5_000;
/** How often an open tab looks for changes from other devices. */
const LOOK_EVERY = 120_000;
const LOOK_AGAIN_AFTER = 15_000;
/** Going round again settles what changed meanwhile. This many times at most, then it waits. */
const MOST_ROUNDS = 4;
/** Longer than any request of another tab that is syncing. */
const WAIT_FOR_TAB = 60_000;

/** Why a save can't be synced while the others can. */
export type SaveProblem = 'save-too-big' | 'account-full' | 'refused' | 'newer' | 'browser-full';

/**
 * The tutorial started meanwhile: the user's own saves are out of reach until
 * it ends. Or the user signed out: what was still running says nothing any more.
 */
class Paused extends Error {}
/** The browser won't store changes, so it can't be told apart what is newest here. */
class NotStored extends Error {}

/**
 * Keeps the saves in this browser and in the user's account the same. The
 * browser's copy is the one the app works with, online or not.
 *
 * Nothing changed is ever overwritten: the account only takes a change made to
 * its newest version, and when a save was changed on both sides, both are kept.
 */
@Injectable({ providedIn: 'root' })
export class Sync {
  private readonly store = inject(PlanStore);
  private readonly library = inject(SaveLibrary);
  private readonly document = inject(DOCUMENT);
  private readonly status = inject(SyncStatus);

  private readonly state = signal<SyncState>(readSyncState());
  /** Whether this site offers accounts. Null until the Saves screen has asked. */
  readonly available = signal<boolean | null>(this.state().on ? true : null);
  readonly signedIn = computed(() => this.state().on);
  /** Signed out in a browser that was signed in, so its account may still have saves. */
  readonly leftAccount = computed(() => !this.state().on && !!this.state().account);
  readonly email = computed(() => this.state().email);
  readonly syncedAt = computed(() => this.state().syncedAt);
  readonly busy = signal(false);
  readonly problem = this.status.problem;
  readonly saveProblems = signal<ReadonlyMap<string, SaveProblem>>(new Map());
  /** In the account, but taken off this device. Not once a backup has brought it back. */
  readonly away = computed(() =>
    Object.entries(this.state().away)
      .filter(([id]) => !this.has(id))
      .map(([id, name]) => ({ id, name })),
  );
  /** Something that happened to the user's saves and needs telling. */
  readonly news = signal('');

  private running: Promise<void> | null = null;
  private again = false;
  /** Another one after signing out, or with another account. */
  private session = 0;
  /** The session that what is running belongs to. */
  private runsFor = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lookedAt = 0;
  /** What failed for a reason that trying again doesn't change, so it isn't sent over and over. */
  private readonly stuck = new Map<string, { tried: string; problem: SaveProblem }>();

  constructor() {
    const window = this.document.defaultView!;
    effect(() => {
      this.library.changes();
      if (this.signedIn()) this.soon();
    });
    const onStorage = ({ key }: StorageEvent) => {
      if (key === SYNC_KEY && !padOpen()) this.show(readSyncState());
    };
    const onVisibility = () => {
      if (!this.signedIn()) return;
      if (this.document.visibilityState === 'hidden') {
        if (this.hasChanges()) void this.sync();
      } else if (Date.now() - this.lookedAt > LOOK_AGAIN_AFTER) void this.sync();
    };
    const onOnline = () => {
      if (this.signedIn()) void this.sync();
    };
    const look = setInterval(() => {
      if (this.signedIn() && this.document.visibilityState === 'visible') void this.sync();
    }, LOOK_EVERY);
    window.addEventListener('storage', onStorage);
    window.addEventListener('online', onOnline);
    this.document.addEventListener('visibilitychange', onVisibility);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(look);
      clearTimeout(this.timer);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', onOnline);
      this.document.removeEventListener('visibilitychange', onVisibility);
    });
  }

  /** On opening the app. Someone who never signed in sends nothing. */
  start(): void {
    if (this.signedIn()) void this.check();
  }

  /** Asks who is signed in, then syncs. */
  async check(): Promise<void> {
    if (padOpen()) return;
    const session = this.session;
    try {
      const { available, user } = await fetchAccount();
      if (padOpen() || session !== this.session) return;
      this.available.set(available);
      if (user) {
        // What was agreed with another account says nothing about this one.
        const known = readSyncState();
        const base = known.account === user.id ? known : NO_SYNC;
        this.change(() => ({ ...base, on: true, account: user.id, email: user.email }));
        this.problem.set(null);
      } else if (this.signedIn()) this.signedOut();
    } catch (error) {
      const kind = error instanceof SyncError ? error.kind : 'unavailable';
      if (this.signedIn()) this.problem.set(kind === 'offline' ? 'offline' : 'unavailable');
      else if (kind === 'unavailable') this.available.set(false);
      return;
    }
    if (this.signedIn()) await this.sync();
  }

  /** Brings both sides together. While it runs, asking again makes it go round once more. */
  sync(): Promise<void> {
    if (padOpen() || !this.signedIn()) return Promise.resolve();
    if (this.running) {
      // That one is from before signing out, and stops at its next answer.
      if (this.runsFor !== this.session) return this.running.then(() => this.sync());
      this.again = true;
      return this.running;
    }
    clearTimeout(this.timer);
    this.busy.set(true);
    this.runsFor = this.session;
    this.running = this.alone(() => this.rounds()).finally(() => {
      this.running = null;
      this.busy.set(false);
      this.lookedAt = Date.now();
    });
    return this.running;
  }

  /** Whether the account has this save, as far as this browser knows. */
  inAccount(id: string): boolean {
    return this.signedIn() && !!this.state().saves[id]?.version;
  }

  /** Whether a save has changes the account doesn't have yet. */
  isChanged(id: string): boolean {
    const local = this.local(id);
    return !!local && this.changed(local, this.state().saves[id]);
  }

  /**
   * Takes a save off this device and leaves it in the account. False when the
   * account hasn't got its latest changes, which would be lost.
   */
  async removeHere(id: string): Promise<boolean> {
    await this.sync();
    this.store.flush();
    if (padOpen() || !this.signedIn() || !this.state().saves[id]?.version || this.isChanged(id)) {
      return false;
    }
    const name = this.nameOf(id);
    this.change((s) => ({ ...s, saves: omit(s.saves, id), away: { ...s.away, [id]: name } }));
    this.store.deleteSave(id);
    return true;
  }

  /** Deletes a save here and in the account. Offline, the account is told later. */
  removeEverywhere(id: string): void {
    const { version = 0, sending } = this.state().saves[id] ?? {};
    const name = this.nameOf(id);
    this.change((s) => ({
      ...s,
      saves: omit(s.saves, id),
      deleting: { ...s.deleting, [id]: { version, name, sending } },
    }));
    this.store.deleteSave(id);
    void this.sync();
  }

  /** Gets a save that was taken off this device from the account again. */
  bringBack(id: string): Promise<void> {
    this.change((s) => ({ ...s, away: omit(s.away, id) }));
    return this.sync();
  }

  /** The saves stay here, and what was agreed is kept for signing in again. */
  async signOut(): Promise<boolean> {
    try {
      await endSession();
    } catch (error) {
      if (!(error instanceof SyncError && error.kind === 'signed-out')) return false;
    }
    this.session++;
    this.change((s) => ({ ...s, on: false }));
    this.problem.set(null);
    this.news.set('');
    return true;
  }

  /** Deletes the account with every save in it. The ones in this browser stay. */
  async removeAccount(): Promise<boolean> {
    try {
      await deleteAccount();
    } catch {
      return false;
    }
    this.change(() => NO_SYNC);
    this.problem.set(null);
    this.saveProblems.set(new Map());
    this.news.set('');
    return true;
  }

  // ---------- One round ----------

  private async rounds(): Promise<void> {
    try {
      for (let round = 0; round < MOST_ROUNDS; round++) {
        this.again = false;
        await this.round();
        if (!this.again) break;
      }
      if (!this.again) this.change((s) => ({ ...s, syncedAt: Date.now() }));
      this.problem.set(null);
    } catch (error) {
      if (error instanceof Paused) return;
      if (error instanceof NotStored) {
        this.problem.set('not-stored');
        return;
      }
      if (!(error instanceof SyncError)) throw error;
      if (error.kind === 'signed-out') this.signedOut();
      else this.problem.set(error.kind === 'offline' ? 'offline' : 'unavailable');
    }
  }

  private async round(): Promise<void> {
    this.mustGoOn();
    const list = await this.after(listRemote());
    // What was changed here a moment ago counts, and what another tab has synced meanwhile.
    this.store.flush();
    this.mustBeStored();
    this.store.follow();
    const remote = new Map(list.filter((r) => isSafeId(r.id)).map((r) => [r.id, r]));
    this.saveProblems.set(new Map());
    await this.tellDeletions(remote);
    const known = [...this.library.saves().map((s) => s.id), ...remote.keys()];
    for (const id of new Set(known)) await this.settle(id, remote.get(id));
    this.tidy(remote);
  }

  private async tellDeletions(remote: Map<string, RemoteSave>): Promise<void> {
    for (const [id, { version, name, sending }] of Object.entries(readSyncState().deleting)) {
      const there = remote.get(id);
      if (there && !there.deleted) {
        try {
          if (there.version === version || (sending && (await this.isPrint(id, sending)))) {
            await this.after(deleteRemote(id, there.version));
            remote.set(id, { ...there, deleted: true, version: there.version + 1 });
          } else {
            // Changed on another device since: that change was never seen here, so it isn't thrown away.
            this.tell(`${name} was changed on another device, so it wasn't deleted`);
          }
        } catch (error) {
          const moved =
            error instanceof SyncError && ['conflict', 'not-found'].includes(error.kind);
          if (!moved) throw error;
          this.again = true;
          continue;
        }
      }
      this.change((s) => ({ ...s, deleting: omit(s.deleting, id) }));
    }
  }

  /** Whether the account has exactly this, as after an upload from here that got no answer. */
  private async isPrint(id: string, print: string): Promise<boolean> {
    const theirs = usable(id, (await this.after(download(id))).text);
    return !!theirs && fingerprint(theirs) === print;
  }

  /** Decides for one save, with what both sides have right now. */
  private async settle(id: string, there: RemoteSave | undefined): Promise<void> {
    this.store.flush();
    this.mustBeStored();
    const here = this.local(id);
    const agreed = this.agreed(id);
    if (!there) {
      if (here) await this.send(id, 0);
      return;
    }
    if (there.deleted) {
      if (!here) return;
      const deletedSince = !!agreed && agreed.version > 0 && there.version > agreed.version;
      if (deletedSince && !this.changed(here, agreed)) this.dropDeleted(id);
      // Changed or added here after it was deleted: it's wanted, so it goes back.
      else await this.send(id, there.version);
      return;
    }
    if (here && agreed?.version === there.version) {
      if (this.changed(here, agreed)) await this.send(id, there.version);
      return;
    }
    const state = readSyncState();
    if (!here && (Object.hasOwn(state.away, id) || Object.hasOwn(state.deleting, id))) return;
    await this.receive(id, there.version);
  }

  /** Uploads a save as it is now. `seen` is the account's version it replaces. */
  private async send(id: string, seen: number): Promise<void> {
    const entry = this.local(id);
    if (!entry) return;
    const print = fingerprint(entry);
    if (this.isStuck(id, print)) return;
    const text = JSON.stringify(makeBackup([entry]));
    if (!usable(id, text)) {
      this.failed(id, 'refused', print);
      return;
    }
    this.agree(id, { version: 0, print: '', ...this.agreed(id), sending: print });
    let version: number;
    try {
      version = await this.after(upload(id, seen, text));
    } catch (error) {
      if (!(error instanceof SyncError)) throw error;
      if (error.kind === 'conflict') this.again = true;
      else if (error.kind === 'save-too-big') this.failed(id, 'save-too-big', print);
      else if (error.kind === 'account-full') this.failed(id, 'account-full');
      else if (error.kind === 'refused' || error.kind === 'not-found') {
        this.failed(id, 'refused', print);
      } else throw error;
      return;
    }
    if (this.has(id)) {
      this.agree(id, { version, print });
      return;
    }
    // Deleted here during the upload: the deletion is about the version that just arrived.
    this.change((s) => ({
      ...s,
      saves: omit(s.saves, id),
      deleting: s.deleting[id]
        ? { ...s.deleting, [id]: { ...s.deleting[id], version } }
        : s.deleting,
    }));
    this.again = true;
  }

  /** Gets the account's version, and works out what it means for the one here. */
  private async receive(id: string, newest: number): Promise<void> {
    if (this.isStuck(id, String(newest))) return;
    let answer: { text: string; version: number };
    try {
      answer = await this.after(download(id));
    } catch (error) {
      if (!(error instanceof SyncError && error.kind === 'not-found')) throw error;
      this.again = true;
      return;
    }
    const { version } = answer;
    const theirs = usable(id, answer.text);
    if (!theirs) {
      // Made by a newer Groundsman, or damaged. Neither side is touched.
      this.failed(id, 'newer', String(version));
      return;
    }
    this.store.flush();
    this.mustBeStored();
    // Read now, not before the download: there is no waiting from here to the end.
    const here = this.local(id);
    if (!here) {
      const state = readSyncState();
      if (Object.hasOwn(state.away, id) || Object.hasOwn(state.deleting, id)) return;
      this.addHere(theirs, version);
      return;
    }
    const agreed = this.agreed(id);
    const print = fingerprint(theirs);
    if (print === fingerprint(here)) {
      this.agree(id, { version, print });
    } else if (agreed?.sending === print) {
      // An upload from here that got no answer. What changed since goes on top of it.
      this.agree(id, { version, print });
      this.again = true;
    } else if (agreed && !this.changed(here, agreed)) {
      this.replaceHere(theirs, version);
    } else {
      this.keepBoth(here, theirs, version);
    }
  }

  private addHere(entry: BackupEntry, version: number): void {
    const { id } = entry.save;
    if (!this.library.add([entry])) {
      // Only this tab would have it, so it's as good as not here.
      this.library.remove(id);
      this.failed(id, 'browser-full');
      return;
    }
    this.agreeAsStored(id, version);
    if (!this.store.hasSave() || this.store.save().sample) this.store.switchTo(id);
  }

  private replaceHere(entry: BackupEntry, version: number): void {
    const { id } = entry.save;
    this.putHere(entry);
    this.agreeAsStored(id, version);
    if (this.isOpen(id)) this.store.follow('Up to date with your other device');
  }

  /**
   * Changed here and on another device. The account's version keeps its place,
   * since the other devices have it, and the one from here goes next to it.
   */
  private keepBoth(here: BackupEntry, theirs: BackupEntry, version: number): void {
    const { id } = here.save;
    const wasOpen = this.isOpen(id);
    const copy = { ...here.save, id: newSaveId(), name: this.copyName(here.save.name) };
    if (!this.library.add([{ save: copy, plans: here.plans }])) {
      this.library.remove(copy.id);
      this.failed(id, 'browser-full');
      return;
    }
    // Whoever is working on it carries on with their own changes.
    if (wasOpen) this.store.switchTo(copy.id);
    this.putHere(theirs);
    this.agreeAsStored(id, version);
    this.tell(`${here.save.name} was also changed on another device. Yours is now ${copy.name}`);
    this.again = true;
  }

  private dropDeleted(id: string): void {
    const name = this.nameOf(id);
    this.change((s) => ({ ...s, saves: omit(s.saves, id) }));
    if (this.isOpen(id)) {
      this.store.editing.set(null);
      this.store.editingFormation.set(null);
    }
    this.store.deleteSave(id);
    this.tell(`${name} was deleted on another device`);
  }

  /** Forgets saves that are neither here nor in the account, and that one was away once it's back. */
  private tidy(remote: Map<string, RemoteSave>): void {
    const there = (id: string) => remote.has(id) && !remote.get(id)!.deleted;
    const keep = <T>(record: Record<string, T>, test: (id: string) => boolean) =>
      Object.fromEntries(Object.entries(record).filter(([id]) => test(id)));
    this.change((s) => ({
      ...s,
      saves: keep(s.saves, (id) => this.has(id)),
      away: keep(s.away, (id) => there(id) && !this.local(id)),
    }));
  }

  // ---------- Helpers ----------

  /** One tab at a time, where the browser can arrange that. The account's versions guard the rest. */
  private async alone(task: () => Promise<void>): Promise<void> {
    const locks = navigator.locks as LockManager | undefined;
    if (!locks) return task();
    let started = false;
    try {
      await locks.request('groundsman.sync', { signal: AbortSignal.timeout(WAIT_FOR_TAB) }, () => {
        started = true;
        return task();
      });
    } catch (error) {
      // Another tab is still at it: it syncs for this one too.
      if (started) throw error;
    }
  }

  /** Waits for an answer, and stops if the tutorial has started or the user signed out meanwhile. */
  private async after<T>(answer: Promise<T>): Promise<T> {
    const result = await answer.then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
    this.mustGoOn();
    if ('error' in result) throw result.error;
    return result.value;
  }

  private mustGoOn(): void {
    if (padOpen() || this.runsFor !== this.session) throw new Paused();
  }

  private mustBeStored(): void {
    if (!allStored()) throw new NotStored();
  }

  private has(id: string): boolean {
    return this.library.saves().some((s) => s.id === id);
  }

  /** From storage, which has the open save's latest too once the store has flushed. */
  private local(id: string): BackupEntry | null {
    return this.has(id) ? this.library.entry(id) : null;
  }

  private nameOf(id: string): string {
    return this.library.saves().find((s) => s.id === id)?.name ?? '';
  }

  private isOpen(id: string): boolean {
    return this.store.hasSave() && this.store.save().id === id;
  }

  private agreed(id: string): Agreed | undefined {
    return readSyncState().saves[id];
  }

  private agree(id: string, agreed: Agreed): void {
    this.change((s) => ({ ...s, saves: { ...s.saves, [id]: agreed } }));
  }

  /** The fingerprint of what the browser gives back, in case storing it tidied something. */
  private agreeAsStored(id: string, version: number): void {
    this.agree(id, { version, print: fingerprint(this.local(id)!) });
  }

  private changed(entry: BackupEntry, agreed: Agreed | undefined): boolean {
    return !agreed || fingerprint(entry) !== agreed.print;
  }

  private hasChanges(): boolean {
    if (padOpen()) return false;
    this.store.flush();
    return (
      Object.keys(this.state().deleting).length > 0 ||
      this.library.saves().some((s) => this.isChanged(s.id))
    );
  }

  /** The formation on screen stays this device's own. */
  private putHere({ save, plans }: BackupEntry): void {
    const formationId = this.local(save.id)?.plans?.formationId ?? plans?.formationId ?? '';
    const all: StoredPlans = { tiers: DEFAULT_TIERS, plans: {}, ...plans, formationId };
    this.library.put(save);
    this.library.putPlans(save.id, all);
    // Halfway stored, it would look like a change made here and go over the newer one.
    this.mustBeStored();
  }

  private copyName(name: string): string {
    const taken = new Set(this.library.saves().map((s) => s.name.toLowerCase()));
    const from = `from ${deviceName()}`;
    let copy = `${name} (${from})`;
    for (let n = 2; taken.has(copy.toLowerCase()); n++) copy = `${name} (${from} ${n})`;
    return copy;
  }

  /** `tried`: what it failed with, when only something else could do better. */
  private failed(id: string, problem: SaveProblem, tried?: string): void {
    if (tried !== undefined) this.stuck.set(id, { tried, problem });
    this.saveProblems.update((all) => new Map(all).set(id, problem));
  }

  private isStuck(id: string, tried: string): boolean {
    const last = this.stuck.get(id);
    if (last?.tried !== tried) return false;
    this.failed(id, last.problem);
    return true;
  }

  private tell(text: string): void {
    this.news.set(text);
    this.store.announce(text);
  }

  private signedOut(): void {
    this.change((s) => ({ ...s, on: false }));
    this.problem.set('signed-out');
  }

  /** Always from what is stored: another tab may have changed it. */
  private change(next: (state: SyncState) => SyncState): void {
    const state = next(readSyncState());
    writeSyncState(state);
    this.show(state);
  }

  private show(state: SyncState): void {
    if (state.account !== this.state().account) this.session++;
    this.state.set(state);
    this.status.on.set(state.on);
  }

  private soon(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.signedIn() && this.hasChanges()) void this.sync();
    }, SETTLE);
  }
}

/** A stored save with nothing missing from it, or null. */
function usable(id: string, text: string): BackupEntry | null {
  try {
    const [{ save, plans, repaired }] = parseBackup(text);
    return save.id === id && !repaired ? { save, plans } : null;
  } catch (error) {
    if (error instanceof BackupError) return null;
    throw error;
  }
}
