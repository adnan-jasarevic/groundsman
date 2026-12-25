import text from '../../../CHANGELOG.md' with { loader: 'text' };
import { compareVersions } from './version';

/** One version's entry in CHANGELOG.md. */
export interface Release {
  version: string;
  /** ISO date. */
  date: string;
  /** Lines above the list of changes, if any. */
  notes: string[];
  changes: string[];
}

/** Reads the entries, in the order they are written. What comes before the first one is left out. */
export function parseChangelog(markdown: string): Release[] {
  const releases: Release[] = [];
  /** The list the last line went to, for a text that runs on over several lines. */
  let last: string[] | null = null;
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = /^## (\d+\.\d+\.\d+) - (\d{4}-\d{2}-\d{2})$/.exec(line);
    if (heading) {
      releases.push({ version: heading[1], date: heading[2], notes: [], changes: [] });
      last = null;
      continue;
    }
    const release = releases.at(-1);
    if (!release || !line) {
      last = null;
    } else if (line.startsWith('- ')) {
      last = release.changes;
      last.push(line.slice(2));
    } else if (last) {
      last.push(`${last.pop()} ${line}`);
    } else {
      last = release.notes;
      last.push(line);
    }
  }
  return releases;
}

/** Every version, newest first. */
export const RELEASES: readonly Release[] = parseChangelog(text);

/** The last version that didn't note what was seen, for people whose last visit isn't known. */
const LAST_UNNOTED = '0.8.2';

/** What to show someone who last saw `since`. */
export function releasesSince(since: string | null, all = RELEASES): readonly Release[] {
  return all.filter((r) => compareVersions(r.version, since ?? LAST_UNNOTED) > 0);
}

/** 25 December 2026. The date is the same wherever it is read. */
export function releaseDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
