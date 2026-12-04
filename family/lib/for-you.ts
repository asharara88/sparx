/**
 * For you (DESIGN.md, "For you"; migration 7080): a short list of small things a member
 * keeps for herself, ticked on the days she does them. Hers alone, and today only: there is
 * no history, so there is no streak, no count and nothing to fall short of.
 *
 * Pure: no "@/" imports, so the unit tests run it as it is.
 */
export interface SelfItem {
  id: string;
  label: string;
  done: boolean;
}

/** The most a list holds, and the longest a line may be (the database refuses more). */
export const MAX_ITEMS = 5;
export const MAX_LABEL = 40;

/**
 * Things to start from, one tap each. Plain names of things: no amount, no time, no
 * "proper" or "enough", and no way it has to be done to count ("sitting down", "hot"). A
 * suggestion with a measure in it is a target.
 */
export const SUGGESTIONS = ["A walk", "A rest", "A shower", "A cup of tea", "A chat with a friend"] as const;

/** The suggestions not on her list yet, whatever the letters' case. */
export function unusedSuggestions(items: { label: string }[]): string[] {
  const have = new Set(items.map((i) => i.label.trim().toLowerCase()));
  return SUGGESTIONS.filter((s) => !have.has(s.toLowerCase()));
}
