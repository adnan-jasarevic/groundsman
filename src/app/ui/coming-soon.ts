export interface PlannedFeature {
  name: string;
  /** What it will do, in a few words. */
  detail: string;
}

/** Planned but not built yet. Take an entry out when its feature ships. */
export const COMING_SOON: readonly PlannedFeature[] = [
  { name: 'Shortlist import', detail: 'Bring the shortlist in from an FM export.' },
  { name: 'Roles and duties', detail: 'A role and duty for each place in a formation.' },
  { name: 'FM24 and FM26 import', detail: 'Squads from older versions of the game.' },
  { name: 'Cloud sync', detail: 'An optional account to use your saves on several devices.' },
];
