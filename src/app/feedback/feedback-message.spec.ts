import { browserName } from './browser-name';
import { Detail, feedbackText, githubIssue, MAX_ADDRESS } from './feedback-message';

const details: Detail[] = [
  { name: 'Version', value: '1.2.3' },
  { name: 'Window', value: '1440 × 900' },
];

/** What GitHub would read from the address. */
const read = (url: string) => {
  const { origin, pathname, searchParams } = new URL(url);
  return {
    to: origin + pathname,
    title: searchParams.get('title')!,
    body: searchParams.get('body')!,
  };
};

describe('The feedback message', () => {
  it('has the kind, the text and the details', () => {
    expect(feedbackText('problem', '  The bench is empty.\r\nIt was full. ', details)).toBe(
      "Something's wrong\n\nThe bench is empty.\nIt was full.\n\nVersion: 1.2.3\nWindow: 1440 × 900",
    );
    expect(feedbackText('idea', 'Print it', [])).toBe('An idea\n\nPrint it');
  });

  it('reaches GitHub word for word, whatever signs are in it', () => {
    const text = 'Names & numbers: 50% #1 + ?a=b 👩🏽‍🚀\nČačić "quoted"\n\n<b>end</b>';
    const { url, cut } = githubIssue('problem', text, details);
    expect(cut).toBe(false);
    expect(url).toMatch(/^[\x21-\x7e]+$/);
    expect(read(url)).toEqual({
      to: 'https://github.com/adnan-jasarevic/groundsman/issues/new',
      title: 'Names & numbers: 50% #1 + ?a=b 👩🏽‍🚀',
      body: feedbackText('problem', text, details),
    });
  });

  it('shortens a long first line in the title only', () => {
    const line = '👍🏽'.repeat(72);
    const { title, body } = read(githubIssue('idea', line, []).url);
    expect(title).toBe(`${'👍🏽'.repeat(69)}…`);
    expect(body).toContain(line);
  });

  it.each([
    ['plain text', 'The same words again. '],
    ['emoji', '👩🏽‍🚀'],
    ['flags', '🇭🇷'],
    ['accents of their own', 'e\u0301'],
    ['Windows line breaks', 'ж\r\n'],
  ])('cuts %s between letters, and keeps the details', (_, piece) => {
    const { url, cut } = githubIssue('problem', piece.repeat(5000), details);
    expect(cut).toBe(true);
    // Also with the address encoded once more, as on the way past GitHub's sign-in page.
    expect(encodeURIComponent(url).length).toBeLessThanOrEqual(MAX_ADDRESS);
    expect(encodeURIComponent(url).length).toBeGreaterThan(MAX_ADDRESS - 200);

    const { body } = read(url);
    expect(body).not.toContain('\uFFFD');
    expect(body.endsWith('Version: 1.2.3\nWindow: 1440 × 900')).toBe(true);
    const kept = body.slice("Something's wrong\n\n".length, body.indexOf('…'));
    const unit = piece.replace('\r\n', '\n');
    const whole = [...new Intl.Segmenter().segment(unit.repeat(5000))].map((s) => s.segment);
    const count = [...new Intl.Segmenter().segment(kept)].length;
    expect(kept).toBe(whole.slice(0, count).join(''));
  });

  it('copes with half an emoji and with one endless letter', () => {
    expect(read(githubIssue('idea', 'a\uD83D b', []).url).body).toContain('a\uFFFD b');
    const { url, cut } = githubIssue('idea', 'e' + '\u0301'.repeat(20_000), []);
    expect(cut).toBe(true);
    expect(encodeURIComponent(url).length).toBeLessThanOrEqual(MAX_ADDRESS);
    expect(read(url).title).toBe('An idea');
  });
});

describe('The name of the browser', () => {
  const webkit = 'AppleWebKit/537.36 (KHTML, like Gecko)';
  it.each([
    [
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${webkit} Chrome/140.0.0.0 Safari/537.36`,
      'Chrome 140 on Windows',
    ],
    [
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${webkit} Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0`,
      'Edge 140 on Windows',
    ],
    [
      'Mozilla/5.0 (X11; Linux x86_64; rv:141.0) Gecko/20100101 Firefox/141.0',
      'Firefox 141 on Linux',
    ],
    [
      `Mozilla/5.0 (Linux; Android 10; K) ${webkit} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`,
      'Samsung Internet 28 on Android',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
      'Safari 26.1 on iPhone',
    ],
    ['Something else', 'Another browser on another system'],
  ])('reads %s', (userAgent, name) => {
    expect(browserName(userAgent)).toBe(name);
  });

  it('tells an iPad from a Mac', () => {
    const agent =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
    expect(browserName(agent)).toBe('Safari 26.0 on Mac');
    expect(browserName(agent, 5)).toBe('Safari 26.0 on iPad');
  });
});
