import { RuleSet } from '../domain/models';
import { sameData } from '../state/same-data';

/**
 * The rule sets to store when another tab may have changed them since the sheet
 * opened: what was edited, added or removed here, and the other tab's word on the rest.
 */
export function mergeRules(opened: RuleSet[], edited: RuleSet[], stored: RuleSet[]): RuleSet[] {
  const before = new Map(opened.map((r) => [r.id, r]));
  const now = new Map(stored.map((r) => [r.id, r]));
  const kept = edited.flatMap((rule) => {
    const touched = !before.has(rule.id) || !sameData(rule, before.get(rule.id));
    return touched ? [rule] : [now.get(rule.id) ?? []].flat();
  });
  return [...kept, ...stored.filter((r) => !before.has(r.id))];
}
