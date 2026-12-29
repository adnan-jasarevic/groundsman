import { Injectable, signal } from '@angular/core';
import { getItem } from '../state/browser-storage';

export const SYNC_KEY = 'groundsman.sync';

export type SyncProblem = 'offline' | 'unavailable' | 'signed-out' | 'not-stored';

/** What the side rail says about syncing. Small, as syncing itself only loads for who uses it. */
@Injectable({ providedIn: 'root' })
export class SyncStatus {
  readonly on = signal(wasOn());
  readonly problem = signal<SyncProblem | null>(null);
}

function wasOn(): boolean {
  try {
    return JSON.parse(getItem(SYNC_KEY) ?? 'null')?.on === true;
  } catch {
    return false;
  }
}
