export interface PlannedFeature {
  name: string;
  /** What it will do, in a few words. */
  detail: string;
}

/** Planned but not built yet. Take an entry out when its feature ships; with none left, nothing about them shows. */
export const COMING_SOON: readonly PlannedFeature[] = [];
