import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { positionsText } from '../domain/manual-edits';
import { Player } from '../domain/models';
import { MOST_PLAYERS } from '../state/backup';
import { PlanStore } from '../state/plan-store';
import { potentialText, rating } from '../ui/figures';
import { Icon } from '../ui/icon';
import { StayingPlayer } from './import-plan';
import { abilityNotices, ImportNotices, rowNotices } from './import-notices';
import { ShortlistImport } from './parse-shortlist';
import { planShortlist } from './shortlist-plan';

/** More names than this in one line are counted instead. */
const MOST_NAMES = 6;

/** What an FM shortlist does to the open save's shortlist, and the button that does it. */
@Component({
  selector: 'app-shortlist-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, ImportNotices],
  // Its parts are rows of the import screen's grid.
  styles: `
    :host {
      display: contents;
    }
  `,
  templateUrl: './shortlist-preview.html',
})
export class ShortlistPreviewPanel {
  protected readonly store = inject(PlanStore);

  readonly file = input.required<ShortlistImport>();
  /** Notices about the file or the save, shown before the ones about its rows. */
  readonly notices = input<string[]>([]);
  readonly imported = output();
  readonly cancelled = output();

  /** The open save, when it's one of the user's own. */
  protected readonly save = computed(() =>
    this.store.hasSave() && !this.store.save().sample ? this.store.save() : null,
  );

  /** Ids of missing targets to take off. Another save has its own. */
  protected readonly ticked = linkedSignal<string | undefined, ReadonlySet<string>>({
    source: () => this.save()?.id,
    computation: () => new Set(),
  });
  protected readonly showUnchanged = signal(false);

  protected readonly preview = computed(() => {
    const save = this.save();
    const { players, issues } = this.file();
    return save && planShortlist(players, save, issues, { remove: this.ticked() });
  });

  /** Targets with changes first. On phones the unchanged ones stay folded until asked for. */
  protected readonly staying = computed(() => {
    const staying = this.preview()?.staying ?? [];
    const flagged = (s: StayingPlayer) => s.unread || s.changes.length > 0;
    return [...staying.filter(flagged), ...staying.filter((s) => !flagged(s))];
  });
  protected readonly updated = computed(
    () => this.staying().filter((s) => s.changes.length).length,
  );
  protected readonly unchanged = computed(
    () => this.staying().filter((s) => !s.unread && !s.changes.length).length,
  );
  protected readonly off = computed(
    () => this.preview()?.missing.filter((t) => this.ticked().has(t.id)).length ?? 0,
  );
  protected readonly allTicked = computed(() => this.off() === this.preview()?.missing.length);

  protected readonly atClub = computed(() =>
    names(this.preview()?.atClub.map((a) => a.row.name) ?? []),
  );
  protected readonly byHand = computed(() =>
    names(this.preview()?.addedKept.map((t) => t.name) ?? []),
  );

  protected readonly lines = computed(() => {
    const file = this.file();
    const lines = [...this.notices(), ...rowNotices(file), ...abilityNotices(file)];
    if (file.lacks.length) {
      lines.push(
        `This view has no ${file.lacks.join(', ')} column. Targets you already have keep theirs, and new ones start without.`,
      );
    }
    return lines;
  });

  /** "3 new, 2 updated, 1 off", or nothing when the file changes nothing. */
  protected readonly counts = computed(() =>
    [
      [this.preview()?.arriving.length ?? 0, 'new'],
      [this.updated(), 'updated'],
      [this.off(), 'off'],
    ]
      .flatMap(([n, what]) => (n ? [`${n} ${what}`] : []))
      .join(', '),
  );

  protected readonly footNote = computed(() => {
    const preview = this.preview();
    if (!preview) return '';
    if (preview.tooMany) {
      const most = MOST_PLAYERS.toLocaleString('en-GB');
      const now = preview.shortlist.length.toLocaleString('en-GB');
      return `A shortlist holds ${most} players at most, and this would make ${now}. Export fewer from FM.`;
    }
    if (!this.counts()) return 'Nothing in this file changes your shortlist.';
    return `This updates ${this.save()!.name}. Your priorities, notes and depth chart places stay.`;
  });

  protected tick(id: string): void {
    this.ticked.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected tickAll(): void {
    this.ticked.set(
      this.allTicked() ? new Set() : new Set(this.preview()?.missing.map((t) => t.id)),
    );
  }

  protected confirm(): void {
    const preview = this.preview();
    if (!preview || preview.tooMany) return;
    this.store.applyShortlist(preview.shortlist);
    this.imported.emit();
  }

  /** "D (C), D (R) · 22" */
  protected who(t: Player): string {
    return `${positionsText(t.positions)} · ${t.age}`;
  }

  /** Their club and what they'd cost, as far as FM says. */
  protected terms(t: Player): string {
    return [t.club, t.askingPrice, t.wage].filter(Boolean).join(' · ');
  }

  /** "3.0 → 4.0", or nothing for a target without stars, as in every FM24 file. */
  protected figures(t: Player): string {
    return t.ability || t.potential ? `${rating(t.ability)} → ${potentialText(t)}` : '';
  }

  protected placesOf(t: Player): string {
    return this.store
      .slotsOf(t.id)
      .map((place) => this.store.slotLabel(place.slotId))
      .join(', ');
  }
}

function names(list: string[]): string {
  const more = list.length - MOST_NAMES;
  return more > 0 ? `${list.slice(0, MOST_NAMES).join(', ')} and ${more} more` : list.join(', ');
}
