/**
 * What a date box holds: an ISO date, '' when it's empty, or null while the
 * date is half typed or its year is out of range (typing "28" gives the year 28).
 * Skip nulls rather than storing them: writing the box back while someone is
 * typing clears the parts they already have.
 */
export function readDate(input: HTMLInputElement): string | null {
  const { badInput, rangeUnderflow, rangeOverflow } = input.validity;
  return badInput || rangeUnderflow || rangeOverflow ? null : input.value;
}

export const DATE_PROBLEM = 'Enter the whole date with a four-digit year, or clear it.';
