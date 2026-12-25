import { DOCUMENT } from '@angular/common';
import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  linkedSignal,
  signal,
} from '@angular/core';
import { getItem, setItem } from './browser-storage';

/** How the app looks. The ids are stored, so only the names shown to people may change. */
export type ThemeId = 'groundsman' | 'whiteboard' | 'blackboard' | 'markerboard';

/** One magnet or shirt per position with the names under it, or one for each player. */
export type Magnets = 'one' | 'each';

/** On a board with a magnet for each player: where the ones behind the starter go. */
export type Cover = 'beside' | 'under';

/** On Groundsman: as with the magnets, or no shirts at all. */
export type Shirts = Magnets | 'text';

/** On Groundsman: how the grass is cut. */
export type Mow = 'stripes' | 'checks';

/** On a board: names and headings written by hand, or in the plain face of the buttons. */
export type Lettering = 'hand' | 'plain';

/** What can be chosen on every board. Kept while another theme is in use. */
export interface BoardLook {
  magnets: Magnets;
  cover: Cover;
  /** Names on the pitch of the depth chart. */
  pitchLettering: Lettering;
  /** Names and headings everywhere else. */
  lettering: Lettering;
}

/** What can be chosen on Groundsman. Kept apart from the boards, so neither changes the other. */
export interface PitchLook {
  shirts: Shirts;
  mow: Mow;
}

export type Look = BoardLook & PitchLook;

/** Players who have left by a later season: greyed out and named, or an empty place. For every theme. */
export type Leavers = 'grey' | 'hidden';

export interface Theme {
  id: ThemeId;
  name: string;
  about: string;
  /** Drawn as a tactics board, with the choices of BoardLook. The others have those of PitchLook. */
  board: boolean;
  scheme: 'dark' | 'light';
  /** The browser's own bar on phones: the colour at the top of the page. */
  color: string;
}

export const THEMES: readonly Theme[] = [
  {
    id: 'groundsman',
    name: 'Groundsman',
    about: 'Shirts on a freshly marked pitch.',
    board: false,
    scheme: 'dark',
    color: '#0c141b',
  },
  {
    id: 'whiteboard',
    name: 'Tactics Board',
    about: 'Marker pens and magnets on a white board.',
    board: true,
    scheme: 'light',
    color: '#dfe4e8',
  },
  {
    id: 'blackboard',
    name: 'Old School',
    about: 'Chalk on slate, with a wooden ledge.',
    board: true,
    scheme: 'dark',
    color: '#4a3122',
  },
  {
    id: 'markerboard',
    name: 'Under the Lights',
    about: 'Bright paint markers on a black board.',
    board: true,
    scheme: 'dark',
    color: '#2d333b',
  },
];

/** The look before anyone picks one, and when what is stored no longer exists. */
export const DEFAULT_THEME: ThemeId = 'groundsman';

// public/theme-boot.js reads the same keys and ids before the app starts.
export const THEME_KEY = 'groundsman.theme';
export const MAGNETS_KEY = 'groundsman.magnets';
export const COVER_KEY = 'groundsman.cover';
export const PITCH_LETTERING_KEY = 'groundsman.pitchLettering';
export const LETTERING_KEY = 'groundsman.lettering';
export const SHIRTS_KEY = 'groundsman.shirts';
export const MOW_KEY = 'groundsman.mow';
export const LEAVERS_KEY = 'groundsman.leavers';

const LOOK_KEYS: Record<keyof Look, string> = {
  magnets: MAGNETS_KEY,
  cover: COVER_KEY,
  pitchLettering: PITCH_LETTERING_KEY,
  lettering: LETTERING_KEY,
  shirts: SHIRTS_KEY,
  mow: MOW_KEY,
};

/** Every key the look is stored under. */
export const STORED_LOOK: readonly string[] = [THEME_KEY, LEAVERS_KEY, ...Object.values(LOOK_KEYS)];

/** The choices a theme uses, as they are written on the page: `data-` and the name. */
export function lookOf(theme: Theme, look: Look): Partial<Look> {
  const { magnets, cover, pitchLettering, lettering, shirts, mow } = look;
  return theme.board
    ? { magnets, ...(magnets === 'each' && { cover }), pitchLettering, lettering }
    : { magnets: layoutOf(theme, look), shirts, mow };
}

/** Every theme lays the depth chart out in one of the same two ways. */
function layoutOf(theme: Theme, look: Look): Magnets {
  return theme.board ? look.magnets : look.shirts === 'each' ? 'each' : 'one';
}

/** The look picked in this browser. It belongs to the person, not to a save. */
@Injectable({ providedIn: 'root' })
export class ThemeStore {
  private readonly doc = inject(DOCUMENT);
  private readonly root = this.doc.documentElement;

  /** What is stored. */
  readonly picked = linkedSignal<ThemeId>(() => readTheme());
  private readonly pickedLook = linkedSignal<Look>(() => readLook());
  /** How players who have left are shown. Not part of a theme, so it's stored as soon as it's picked. */
  readonly leavers = linkedSignal<Leavers>(() => readLeavers());
  /** A look being tried out, not stored until it is picked. */
  readonly trying = signal<({ theme: ThemeId } & Look) | null>(null);

  readonly theme = computed(() => {
    const id = this.trying()?.theme ?? this.picked();
    return themeOf(id);
  });
  /** Every choice, also those the theme in use has no part in. */
  readonly look = computed<Look>(() => this.trying() ?? this.pickedLook());
  /** One magnet or shirt per position, or one per player. */
  readonly magnets = computed(() => layoutOf(this.theme(), this.look()));

  constructor() {
    effect(() => {
      const theme = this.theme();
      this.root.dataset['theme'] = theme.id;
      this.root.toggleAttribute('data-board', theme.board);
      const look = lookOf(theme, this.look());
      for (const name of Object.keys(LOOK_KEYS) as (keyof Look)[]) {
        if (look[name]) this.root.dataset[name] = look[name];
        else delete this.root.dataset[name];
      }
      this.doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.color);
    });

    // Picked in another tab: follow it, unless a look is being tried out here.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && !STORED_LOOK.includes(e.key)) return;
      this.picked.set(readTheme());
      this.pickedLook.set(readLook());
      this.leavers.set(readLeavers());
    };
    const win = this.doc.defaultView;
    win?.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => win?.removeEventListener('storage', onStorage));
  }

  setLeavers(leavers: Leavers): void {
    setItem(LEAVERS_KEY, leavers);
    this.leavers.set(leavers);
  }

  /** Shows a look on every screen without storing it. Trying the one in use ends the trial. */
  tryOut(theme: ThemeId, change: Partial<Look> = {}): void {
    const look = { ...this.look(), ...change };
    const shown = (l: Look) => Object.values(lookOf(themeOf(theme), l)).join();
    const same = theme === this.picked() && shown(look) === shown(this.pickedLook());
    this.trying.set(same ? null : { ...look, theme });
  }

  /** Stores the look being tried out. */
  keep(): void {
    const trying = this.trying();
    if (trying) this.pick(trying.theme, trying);
  }

  /** Back to the stored look. */
  goBack(): void {
    this.trying.set(null);
  }

  /** Stores a theme with its own choices. Anything tried on another theme on the way is dropped. */
  pick(theme: ThemeId, change: Partial<Look> = {}): void {
    const own: (keyof Look)[] = themeOf(theme).board
      ? ['magnets', 'cover', 'pitchLettering', 'lettering']
      : ['shirts', 'mow'];
    const look = { ...this.pickedLook() };
    setItem(THEME_KEY, theme);
    for (const name of own) {
      Object.assign(look, { [name]: change[name] ?? look[name] });
      setItem(LOOK_KEYS[name], look[name]);
    }
    this.trying.set(null);
    this.picked.set(theme);
    this.pickedLook.set(look);
  }
}

function themeOf(id: ThemeId): Theme {
  return THEMES.find((t) => t.id === id)!;
}

function readLook(): Look {
  const shirts = getItem(SHIRTS_KEY);
  return {
    magnets: getItem(MAGNETS_KEY) === 'each' ? 'each' : 'one',
    cover: getItem(COVER_KEY) === 'under' ? 'under' : 'beside',
    pitchLettering: getItem(PITCH_LETTERING_KEY) === 'plain' ? 'plain' : 'hand',
    lettering: getItem(LETTERING_KEY) === 'plain' ? 'plain' : 'hand',
    shirts: shirts === 'each' || shirts === 'text' ? shirts : 'one',
    mow: getItem(MOW_KEY) === 'checks' ? 'checks' : 'stripes',
  };
}

function readLeavers(): Leavers {
  return getItem(LEAVERS_KEY) === 'hidden' ? 'hidden' : 'grey';
}

function readTheme(): ThemeId {
  const stored = getItem(THEME_KEY);
  return THEMES.find((t) => t.id === stored)?.id ?? DEFAULT_THEME;
}
