import { Injectable, signal } from '@angular/core';

/** Which screen's help is open in the panel, if any. */
@Injectable({ providedIn: 'root' })
export class HelpStore {
  readonly topic = signal<string | null>(null);

  open(topic: string): void {
    this.topic.set(topic);
  }

  close(): void {
    this.topic.set(null);
  }
}
