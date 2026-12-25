import { version } from '../../../package.json';
import { parseChangelog, releaseDate, RELEASES, releasesSince } from './changelog';
import { compareVersions, isVersion } from './version';

describe('CHANGELOG.md', () => {
  it('starts with the version in package.json', () => {
    expect(RELEASES[0].version).toBe(version);
  });

  it('lists every version once, newest first, each with a real date and something to say', () => {
    expect(RELEASES.length).toBeGreaterThan(13);
    expect(RELEASES.at(-1)!.version).toBe('0.1.0');
    RELEASES.forEach((r, i) => {
      if (i) expect(compareVersions(RELEASES[i - 1].version, r.version)).toBeGreaterThan(0);
      if (i) expect(RELEASES[i - 1].date >= r.date).toBe(true);
      expect(new Date(r.date).toISOString()).toContain(r.date);
      expect(r.changes.length, r.version).toBeGreaterThan(0);
    });
  });

  it('is plain text, since the app shows it as it is written', () => {
    const lines = RELEASES.flatMap((r) => [...r.notes, ...r.changes]);
    for (const line of lines) expect(line).not.toMatch(/[`*_#<>]|\]\(|^[-+] /);
  });
});

describe('parseChangelog', () => {
  it('reads versions, dates, notes and changes, also ones that run over several lines', () => {
    const text = [
      '# Changelog',
      '',
      'About versions.',
      '',
      '## 1.10.0 - 2027-01-02',
      '',
      'First',
      'note.',
      '',
      '- One',
      '  thing.',
      '- Another.',
      '## 1.9.0 - 2026-12-31',
      '',
    ].join('\r\n');
    expect(parseChangelog(text)).toEqual([
      {
        version: '1.10.0',
        date: '2027-01-02',
        notes: ['First note.'],
        changes: ['One thing.', 'Another.'],
      },
      { version: '1.9.0', date: '2026-12-31', notes: [], changes: [] },
    ]);
  });

  it('finds nothing in a text without versions', () => {
    expect(parseChangelog('')).toEqual([]);
    expect(parseChangelog('- A line on its own')).toEqual([]);
  });
});

describe('releasesSince', () => {
  it('lists every version after the one last seen', () => {
    const versions = releasesSince('0.10.0').map((r) => r.version);
    expect(versions.slice(-3)).toEqual(['0.13.0', '0.12.0', '0.11.0']);
    expect(releasesSince(version)).toEqual([]);
  });

  it('starts at the new look when the last one seen is not known', () => {
    expect(releasesSince(null)).toEqual(releasesSince('0.10.0'));
    expect(releasesSince(null).at(-1)!.version).toBe('0.11.0');
  });
});

describe('versions and dates', () => {
  it('compares by number, not by letter', () => {
    expect(compareVersions('0.10.0', '0.9.0')).toBeGreaterThan(0);
    expect(compareVersions('0.8.1', '0.8.2')).toBeLessThan(0);
    expect(compareVersions('1.0.0', '0.99.9')).toBeGreaterThan(0);
    expect(compareVersions('0.12.0', '0.12.0')).toBe(0);
  });

  it('knows a version from junk', () => {
    expect(isVersion('0.12.0')).toBe(true);
    for (const junk of [null, '', 'null', '0.12', 'v0.12.0', '0.12.0-beta', '"0.12.0"', '{}'])
      expect(isVersion(junk)).toBe(false);
  });

  it('writes dates out', () => {
    expect(releaseDate('2026-12-25')).toBe('25 December 2026');
  });
});
