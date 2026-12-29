import { computed, Injectable, signal } from '@angular/core';
import { GameVersion, SaveFile } from '../domain/models';
import { BackupEntry, localDate } from './backup';
import { askToKeep } from './keep-storage';
import { allStored, padOpen, storageAvailable } from './browser-storage';
import {
  Library,
  readLibrary,
  readPlans,
  readSave,
  removeSave,
  storageBytes,
  storedLibrary,
  StoredPlans,
  writeLibrary,
  writePlans,
  writeSave,
} from './save-storage';

/** What the switcher and the saves screen show without loading every squad. */
export interface SaveSummary {
  id: string;
  name: string;
  club: string;
  shortCode: string;
  game: GameVersion;
  dataAsOf: string;
  players: number;
}

/** Why this browser isn't keeping changes: storage blocked outright, or full. */
export type StorageProblem = 'unavailable' | 'full' | null;

function summarise(save: SaveFile): SaveSummary {
  return {
    id: save.id,
    name: save.name,
    club: save.club,
    shortCode: save.shortCode,
    game: save.game,
    dataAsOf: save.dataAsOf,
    players: save.players.length,
  };
}

/** The saves kept in this browser. PlanStore holds the one that's open. */
@Injectable({ providedIn: 'root' })
export class SaveLibrary {
  private readonly library = signal<Library>(readLibrary());
  private readonly summaries = signal<Map<string, SaveSummary>>(this.readSummaries());

  readonly saves = computed(() =>
    this.library().ids.flatMap((id) => {
      const s = this.summaries().get(id);
      return s ? [s] : [];
    }),
  );
  readonly activeId = computed(() => this.library().activeId);
  readonly lastBackup = computed(() => this.library().lastBackup);
  /** Saves exist and no backup is younger than two weeks. */
  readonly backupDue = computed(() => {
    const last = this.lastBackup();
    if (!this.saves().length) return false;
    return !last || Date.now() - new Date(`${last}T00:00`).getTime() > 14 * 86_400_000;
  });
  readonly problem = signal<StorageProblem>(storageAvailable() ? null : 'unavailable');
  /** Bumped on every write so the size readout follows along. */
  private readonly writes = signal(0);
  /** Goes up with everything stored from this tab. */
  readonly changes = this.writes.asReadonly();
  readonly bytes = computed(() => (this.writes(), storageBytes()));

  /** The save to open on start: the last one used. */
  active(): SaveFile | null {
    const id = this.activeId();
    return id ? readSave(id) : null;
  }

  entry(id: string): BackupEntry | null {
    const save = readSave(id);
    return save ? { save, plans: readPlans(id) } : null;
  }

  /** Reads it all again. This tab's open save stays the open one, whatever another tab opened since. */
  reload(openId: string | null): void {
    const library = readLibrary();
    const activeId = openId && library.ids.includes(openId) ? openId : library.activeId;
    this.library.set({ ...library, activeId });
    this.summaries.set(this.readSummaries());
  }

  /** The list as the browser has it now, with what another tab added or deleted, and this tab's open save. */
  private latest(): Library {
    return { ...this.library(), ...storedLibrary(), activeId: this.library().activeId };
  }

  setActive(id: string): void {
    this.commit({ ...this.latest(), activeId: id });
  }

  /** Adds saves (an import as a new save, or a restore) and their plans. Returns false if storage refused. */
  add(entries: BackupEntry[]): boolean {
    let ok = true;
    for (const { save, plans } of entries) {
      ok = writeSave(save) && ok;
      if (plans) ok = writePlans(save.id, plans) && ok;
    }
    const latest = this.latest();
    const ids = [...new Set([...latest.ids, ...entries.map((e) => e.save.id)])];
    ok = this.commit({ ...latest, ids }) && ok;
    this.refresh(entries.map((e) => e.save));
    return this.report(ok);
  }

  /** Stores a changed save that's already in the list (a re-import or a rename). */
  put(save: SaveFile): boolean {
    const unlisted = !storedLibrary();
    let ok = writeSave(save);
    // Site data cleared while this tab was open: a save no list names could never be opened again.
    if (unlisted) ok = this.commit(this.library()) && ok;
    this.refresh([save]);
    return this.report(ok);
  }

  /** `known`: the lineups this tab has seen, so ones added in another tab are kept. */
  putPlans(id: string, plans: StoredPlans, known?: ReadonlySet<string>): boolean {
    return this.report(writePlans(id, plans, known));
  }

  remove(id: string): void {
    removeSave(id);
    const latest = this.latest();
    const ids = latest.ids.filter((x) => x !== id);
    const activeId = latest.activeId === id ? (ids[0] ?? null) : latest.activeId;
    this.commit({ ...latest, ids, activeId });
    const next = new Map(this.summaries());
    next.delete(id);
    this.summaries.set(next);
  }

  markBackedUp(now = new Date()): void {
    this.commit({ ...this.latest(), lastBackup: localDate(now) });
  }

  private commit(library: Library): boolean {
    this.library.set(library);
    return this.report(writeLibrary(library));
  }

  private refresh(saves: SaveFile[]): void {
    const next = new Map(this.summaries());
    for (const save of saves) next.set(save.id, summarise(save));
    this.summaries.set(next);
  }

  /** Remembers whether everything is stored by now, so the screens can say when it isn't. */
  private report(ok: boolean): boolean {
    // On the tutorial's scratch pad: says nothing about what the browser stores.
    if (padOpen()) return ok;
    this.writes.update((n) => n + 1);
    if (ok) void askToKeep();
    if (allStored()) this.problem.set(null);
    else this.problem.set(storageAvailable() ? 'full' : 'unavailable');
    return ok;
  }

  private readSummaries(): Map<string, SaveSummary> {
    const map = new Map<string, SaveSummary>();
    for (const id of this.library().ids) {
      const save = readSave(id);
      if (save) map.set(id, summarise(save));
    }
    return map;
  }
}
