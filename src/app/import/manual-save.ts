import { BY_HAND } from '../domain/manual-edits';
import { GameVersion, SaveFile, SeasonStyle } from '../domain/models';
import { localDate } from '../state/backup';
import { newSaveId } from '../state/save-storage';
import { shortCode } from './import-plan';

export interface ManualDetails {
  /** The save's own name, e.g. "Harju long game". */
  name: string;
  club: string;
  game: GameVersion;
  seasonStyle: SeasonStyle;
  currentSeason: number;
}

/** The games a save can be from, newest first. */
export const GAMES: readonly GameVersion[] = ['FM27', 'FM26', 'FM24'];

/** The season each game starts in, for a save that gives no other clue. */
export const FIRST_SEASON: Record<GameVersion, number> = { FM24: 2023, FM26: 2025, FM27: 2026 };

/** A new save with nobody in it, for typing a squad in by hand. */
export function emptySave(details: ManualDetails, now = new Date()): SaveFile {
  const club = details.club.trim();
  return {
    id: newSaveId(),
    name: details.name.trim() || club,
    club,
    shortCode: shortCode(club),
    game: details.game,
    seasonStyle: details.seasonStyle,
    currentSeason: details.currentSeason,
    dataAsOf: localDate(now),
    dataNote: BY_HAND,
    players: [],
    shortlist: [],
  };
}
