import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { Icon } from '../ui/icon';
import { SquadImport } from './parse-squad';

/** What to check about the file as a whole. */
export function fileNotices(file: SquadImport, guessed: boolean): string[] {
  const lines: string[] = [];
  if (file.headersMoved) {
    lines.push(
      "The column headers in this export weren't above their own values, so Groundsman lined them up. Check a few players before you import.",
    );
  }
  if (guessed) {
    lines.push(
      "This file isn't saved as UTF-8, so some accented letters may be wrong. Check the names before you import.",
    );
  }
  return lines;
}

/** Rows and values that couldn't be read. */
export function rowNotices(file: SquadImport): string[] {
  return file.issues.map((i) => {
    if (i.row === 0) return i.message;
    const who = i.player ? `${i.player}, row ${i.row}` : `Row ${i.row}`;
    return `${who}: ${i.message}${i.skipped ? ' Not imported.' : ''}`;
  });
}

export function abilityNotices(file: SquadImport): string[] {
  const lines: string[] = [];
  const n = file.players.filter((p) => p.ability && p.ability.max !== p.ability.min).length;
  if (n) {
    lines.push(
      `${n} ${n === 1 ? 'player has' : 'players have'} ability as a range. The low end is used.`,
    );
  }
  if (
    !file.missing.includes('ability') &&
    file.players.every((p) => !p.ability && !p.unread?.includes('ability'))
  ) {
    lines.push('This file has no ability stars. You can set them when you edit a player.');
  }
  return lines;
}

/** Everything to know about a file before importing it, the first two lines at first. */
@Component({
  selector: 'app-import-notices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  styles: `
    :host {
      display: contents;
    }
  `,
  template: `
    @if (lines().length) {
      <section class="import-problems" aria-label="Problems">
        <app-icon name="alert" />
        <ul>
          @for (line of shown(); track $index) {
            <li>{{ line }}</li>
          }
        </ul>
        @if (lines().length > 2) {
          <button type="button" class="text-btn" (click)="all.set(!all())">
            {{ all() ? 'Show fewer' : 'Show all ' + lines().length }}
          </button>
        }
      </section>
    }
  `,
})
export class ImportNotices {
  readonly lines = input.required<string[]>();
  protected readonly all = signal(false);
  protected readonly shown = computed(() => (this.all() ? this.lines() : this.lines().slice(0, 2)));
}
