import { DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';
import { PlanStore } from './plan-store';
import { isSaveData } from './save-storage';

/**
 * Keeps this tab up to date with what another one stores, so neither writes
 * over the other. Browsers tell the other tabs about every change, except one
 * that is frozen or put aside for Back: that one looks again when it's shown.
 */
@Injectable({ providedIn: 'root' })
export class OtherTabs {
  constructor() {
    const store = inject(PlanStore);
    const document = inject(DOCUMENT);
    const window = document.defaultView!;
    const onStorage = ({ key }: StorageEvent) => {
      if (key !== null && isSaveData(key)) store.follow();
    };
    const onShown = () => {
      if (document.visibilityState === 'visible') store.follow();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onShown);
    document.addEventListener('visibilitychange', onShown);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', onShown);
      document.removeEventListener('visibilitychange', onShown);
    });
  }
}
