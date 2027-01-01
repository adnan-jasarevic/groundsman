export type FeedbackKind = 'problem' | 'idea';

export const KIND_NAME: Record<FeedbackKind, string> = {
  problem: "Something's wrong",
  idea: 'An idea',
};

/** A technical detail as it is shown and as it is written in the message. */
export interface Detail {
  name: string;
  value: string;
}

const NEW_ISSUE = 'https://github.com/adnan-jasarevic/groundsman/issues/new';

/**
 * GitHub shows an error for addresses over about 6,500 characters (tried in January 2027). Someone
 * who isn't signed in goes past the sign-in page, which carries the address encoded a second time,
 * so that is the length that has to fit.
 */
export const MAX_ADDRESS = 6000;
const MAX_TITLE = 70;
const CUT_NOTE = '(The end was too long to fit. Please paste the rest here.)';

/** The whole message: the same words for copying and for GitHub. */
export function feedbackText(kind: FeedbackKind, text: string, details: readonly Detail[]): string {
  const about = details.map((d) => `${d.name}: ${d.value}`).join('\n');
  return [KIND_NAME[kind], tidy(text), about].filter(Boolean).join('\n\n');
}

/** The address of a new issue with the message filled in, and whether its end had to be left out. */
export function githubIssue(
  kind: FeedbackKind,
  text: string,
  details: readonly Detail[],
): { url: string; cut: boolean } {
  const whole = tidy(text);
  const address = (part: string, note = '') =>
    `${NEW_ISSUE}?title=${encodeURIComponent(titleOf(part) || KIND_NAME[kind])}` +
    `&body=${encodeURIComponent(feedbackText(kind, part + note, details))}`;
  const fits = (url: string) => encodeURIComponent(url).length <= MAX_ADDRESS;

  const url = address(whole);
  if (fits(url)) return { url, cut: false };

  // What is past the limit can't fit either, so a huge paste isn't searched to its end.
  const letters = lettersOf(tidy(whole.slice(0, MAX_ADDRESS)));
  const start = (count: number) =>
    address(letters.slice(0, count).join('').trimEnd(), `…\n\n${CUT_NOTE}`);
  let fit = 0;
  let over = letters.length;
  while (over - fit > 1) {
    const middle = (fit + over) >> 1;
    if (fits(start(middle))) fit = middle;
    else over = middle;
  }
  return { url: start(fit), cut: true };
}

/** One kind of line break, and no half emoji, which can't be written in an address. */
function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\p{Surrogate}/gu, '\uFFFD')
    .trim();
}

/** The first line, shortened. */
function titleOf(text: string): string {
  const letters = lettersOf(tidy(text.split('\n', 1)[0].slice(0, 1000)));
  if (letters.length <= MAX_TITLE) return letters.join('');
  return `${letters
    .slice(0, MAX_TITLE - 1)
    .join('')
    .trimEnd()}…`;
}

/** Letters as people count them, so that a flag, a family or an accent isn't cut in half. */
function lettersOf(text: string): string[] {
  return Array.from(new Intl.Segmenter().segment(text), (s) => s.segment);
}
