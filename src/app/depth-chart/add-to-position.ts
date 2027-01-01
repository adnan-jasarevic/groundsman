import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  compareTeams,
  Familiarity,
  FAMILIARITY_LABEL,
  otherTeam,
  Player,
  POSITION_LABEL,
} from '../domain/models';
import { ageAt, familiarityFor, isAgeing } from '../domain/projection';
import { PlanStore, tierName } from '../state/plan-store';
import { potentialText, rating } from '../ui/figures';
import { fold } from '../ui/fold';
import { Icon } from '../ui/icon';

interface Candidate {
  player: Player;
  known: number;
  /** "Natural" down to "Unconvincing"; empty when the position isn't one of theirs. */
  fit: string;
  /** Where they are now: "Bench", "Shortlist", or their places in the plan. Another team goes first: "U21 · Bench". */
  where: string;
  age: number;
  contract: string;
  state: string;
}

/** Lists everyone who could be added to a position, the first team and the ones who know it first. */
@Component({
  selector: 'app-add-to-position',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <dialog #sheet class="editor" aria-labelledby="add-title" (close)="close()">
      @if (slot(); as s) {
        <div class="editor-form">
          <header class="editor-head">
            <div>
              <h2 id="add-title">Add to {{ store.slotLabel(s.id) }}</h2>
              <p>{{ outcome() }}</p>
            </div>
            <button type="button" class="icon-btn" (click)="close()" aria-label="Close">
              <app-icon name="close" [size]="18" />
            </button>
          </header>

          <div class="body">
            <label class="find">
              <span class="sr-only">Find a player</span>
              <app-icon name="search" />
              <input
                type="search"
                autocomplete="off"
                placeholder="Find a player"
                [value]="query()"
                (input)="query.set($any($event.target).value)"
              />
            </label>

            @for (group of groups(); track group.title) {
              @if (group.rows.length) {
                <section [attr.aria-label]="group.title">
                  <div class="cols">
                    <h3>{{ group.title }}</h3>
                    <span>Age</span><span>Ability</span><span>Potential</span><span>Ends</span>
                  </div>
                  <ul>
                    @for (c of group.rows; track c.player.id) {
                      <li>
                        <button type="button" class="add-row" (click)="add(c.player)">
                          <span class="pick-name">
                            <strong>{{ c.player.name }}</strong>
                            <small>{{ c.fit ? c.fit + ' · ' : '' }}{{ c.where }}</small>
                          </span>
                          <span class="num" [class.old]="!c.player.target && ageing(c.age)"
                            ><span class="sr-only">, age </span>{{ c.age }}</span
                          >
                          <span class="num abl"
                            ><span class="sr-only">, ability </span
                            >{{ rating(c.player.ability) }}</span
                          >
                          <span class="num"
                            ><span class="sr-only">, potential </span
                            >{{ potentialText(c.player) }}</span
                          >
                          <span class="end"
                            ><span class="sr-only">, contract ends </span
                            ><span class="contract" [attr.data-state]="c.state">{{
                              c.contract
                            }}</span></span
                          >
                        </button>
                      </li>
                    }
                  </ul>
                </section>
              }
            }
            @if (!groups()[0].rows.length && !groups()[1].rows.length) {
              <p class="none">
                {{
                  query().trim() ? 'Nobody by that name is left to add.' : 'Nobody is left to add.'
                }}
              </p>
            }
          </div>

          <footer class="editor-foot">
            <p>Not in the squad yet?</p>
            <button type="button" class="btn" (click)="addNew()">
              <app-icon name="plus" [size]="15" />New player
            </button>
          </footer>
        </div>
      }
    </dialog>
  `,
  styles: `
    dialog {
      width: min(520px, 100vw);
    }
    .body {
      display: grid;
      align-content: start;
      gap: 20px;
      padding: 16px 24px 28px;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .find {
      position: relative;
    }
    .find .icon {
      position: absolute;
      left: 11px;
      top: 12px;
      color: var(--chalk-3);
    }
    .find input {
      width: 100%;
      height: 40px;
      padding: 0 12px 0 36px;
      border: 1px solid var(--line);
      border-radius: 6px;
      background: var(--raise);
      color: var(--chalk);
      font-size: 15px;
    }
    .find input::placeholder {
      color: var(--chalk-3);
    }
    .cols,
    .add-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 30px 46px 56px 42px;
      align-items: center;
      gap: 8px;
      padding: 0 10px;
    }
    .cols {
      padding-bottom: 6px;
      font: 600 12.5px var(--cond);
      color: var(--chalk-3);
      text-align: right;
    }
    h3 {
      font: 600 15px/1 var(--cond);
      letter-spacing: 0.02em;
      text-align: left;
      color: var(--chalk-2);
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      border-top: 1px solid var(--line);
    }
    .add-row {
      width: 100%;
      min-height: 50px;
      border: 0;
      background: none;
      color: var(--chalk-2);
      text-align: left;
      cursor: pointer;
    }
    .add-row:hover {
      background: var(--raise);
    }
    .add-row:focus-visible {
      outline-offset: -2px;
    }
    .pick-name {
      display: grid;
      min-width: 0;
    }
    .pick-name strong {
      overflow: hidden;
      font: 600 16px/1.25 var(--cond);
      color: var(--chalk);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pick-name small {
      font-size: 12.5px;
      color: var(--chalk-3);
    }
    .num,
    .end {
      font: 600 15px var(--cond);
      text-align: right;
      white-space: nowrap;
    }
    .num.abl {
      color: var(--chalk);
    }
    .num.old {
      color: var(--amber-text);
    }
    .none,
    .editor-foot p {
      color: var(--chalk-2);
    }
    .editor-foot p {
      margin-right: auto;
    }
    @media (max-width: 760px) {
      .body {
        padding: 14px 16px 24px;
      }
      .cols,
      .add-row {
        gap: 6px;
        padding: 0 4px;
      }
    }
  `,
})
export class AddToPosition {
  protected readonly store = inject(PlanStore);
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  protected readonly rating = rating;
  protected readonly potentialText = potentialText;
  protected readonly ageing = isAgeing;
  protected readonly query = signal('');

  protected readonly slot = computed(() => {
    const id = this.store.addingTo();
    return this.store.formation().slots.find((s) => s.id === id) ?? null;
  });

  /** What picking someone does: the tier they get, and who drops out of a full card. */
  protected readonly outcome = computed(() => {
    const slot = this.slot();
    if (!slot) return '';
    const current = this.store.plan().slots[slot.id] ?? [];
    const tier = this.store.addingTier() ?? this.store.nextTier(slot.id);
    // The new player's id only has to differ from everyone on the card.
    const { ids, pushed } = this.store.placeIn(current, 'new', tier);
    const moved = this.store.hiddenMoves(current, ids);
    const text = `Goes in as ${tierName(ids.indexOf('new'))}. ${moved && `${moved}. `}Anyone already in the plan keeps their other place too.`;
    const out = pushed && this.store.byId().get(pushed);
    return out
      ? `All ${ids.length} tiers are taken, so ${this.store.nameOf(out)} drops out. ${text}`
      : text;
  });

  protected readonly groups = computed(() => {
    const slot = this.slot();
    if (!slot)
      return [
        { title: '', rows: [] as Candidate[] },
        { title: '', rows: [] },
      ];
    const here = new Set(this.store.plan().slots[slot.id] ?? []);
    const query = plain(this.query());
    const rows = [...this.store.byId().values()]
      .filter((p) => !here.has(p.id) && !this.store.hides(p))
      .filter((p) => plain(`${p.name} ${p.known ?? ''}`).includes(query))
      .map((p) => this.candidate(p, familiarityFor(p, slot.position)))
      .sort(
        (a, b) =>
          Number(a.state === 'left') - Number(b.state === 'left') ||
          compareTeams(a.player, b.player) ||
          b.known - a.known ||
          b.player.ability - a.player.ability ||
          a.player.name.localeCompare(b.player.name),
      );
    return [
      { title: `Can play ${POSITION_LABEL[slot.position]}`, rows: rows.filter((r) => r.known > 0) },
      { title: 'Everyone else', rows: rows.filter((r) => r.known <= 0) },
    ];
  });

  constructor() {
    effect(() => {
      const open = this.slot() !== null;
      untracked(() => {
        const dialog = this.dialog().nativeElement;
        if (!open) {
          if (dialog.open) dialog.close();
          return;
        }
        this.query.set('');
        afterNextRender(
          () => {
            if (!dialog.open) dialog.showModal();
          },
          { injector: this.injector },
        );
      });
    });
  }

  protected add(player: Player): void {
    const slotId = this.slot()!.id;
    this.store.addTo(player.id, slotId, this.store.addingTier() ?? undefined);
    this.close();
    afterNextRender(
      () => {
        // Opened from an open tier, its button is gone now that the tier is filled.
        if (this.doc.activeElement !== this.doc.body) return;
        const add = this.doc.querySelectorAll<HTMLElement>(`[data-drop="${slotId}"] .add-here`);
        [...add].at(-1)?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected addNew(): void {
    this.close();
    this.store.edit('new');
  }

  /** Esc and the dialog's own close end up here too. */
  protected close(): void {
    this.store.closeAdd();
  }

  private candidate(player: Player, known: number): Candidate {
    const state = this.store.contractOf(player);
    const places = this.store
      .slotsOf(player.id)
      .map((pl) => `${this.store.slotLabel(pl.slotId)} ${tierName(pl.tier)}`);
    return {
      player,
      known,
      fit: known > 0 ? FAMILIARITY_LABEL[known as Familiarity] : '',
      where: [otherTeam(player), places.join(', ') || (player.target ? 'Shortlist' : 'Bench')]
        .filter(Boolean)
        .join(' · '),
      age: ageAt(player, this.store.baseSeason(), this.store.season()),
      contract: player.target
        ? '–'
        : state === 'left'
          ? 'Left'
          : (player.contractExpires?.slice(0, 4) ?? '–'),
      state,
    };
  }
}

/** For searching: lower case, without accents. */
function plain(text: string): string {
  return fold(text).trim();
}
