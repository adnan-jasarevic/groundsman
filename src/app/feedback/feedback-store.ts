import { Injectable, signal } from '@angular/core';

/** Whether Send feedback is open. Small, as it loads with the app: the dialog has a file of its own. */
@Injectable({ providedIn: 'root' })
export class FeedbackStore {
  readonly isOpen = signal(false);
  private opener: HTMLElement | null = null;

  /** Takes what opened it, so the focus can go back there. */
  open(opener: EventTarget | null): void {
    this.opener = opener as HTMLElement | null;
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }

  /** By hand: Safari doesn't focus a button that is clicked, so the browser wouldn't know it. */
  returnFocus(): void {
    this.opener?.focus({ preventScroll: true });
    this.opener = null;
  }
}
