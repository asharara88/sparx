/**
 * What counts as one feed (9 December 2026, Mido). A feed logged within 30 minutes of
 * another is the same feed: the left side and then the right, a breastfeed and its top-up
 * bottle, a bottle given in two goes. Every count of feeds in the app goes by this; the
 * entries themselves stay as they were saved, each in the day's list, and what went in
 * (millilitres, minutes at the breast, sides) is still summed over all of them.
 *
 * The rule, the same in the database (migration 7110, private.feed_end and the three
 * functions that count):
 *   - a feed entry that starts no more than SAME_FEED_MIN minutes after the end of an
 *     earlier one joins it, and so do the ones after it, each measured from the latest end
 *     so far (0:00, 0:25 and 0:50 are one feed);
 *   - an entry's end is when its timer was stopped; with no end (a bottle, a feed still
 *     running), or with an end the app guessed (payload auto_end), it is its start;
 *   - a feed belongs to the day, and is the kind (breast or bottle), of its first entry.
 *
 * Pure: no "@/" imports, so the unit tests load it on its own.
 */

/** Feeds this close together are one feed. */
export const SAME_FEED_MIN = 30;

export interface FeedLike {
  /** ISO; the tests' bare entries leave it out. */
  occurred_at?: string;
  ended_at?: string | null;
  payload: Record<string, unknown>;
}

/** When an entry's feeding ended, for the rule above (ms). */
export function feedEnd(e: FeedLike): number {
  const start = Date.parse(e.occurred_at ?? "");
  if (!e.ended_at || e.payload?.auto_end === true) return start;
  return Math.max(start, Date.parse(e.ended_at));
}

/**
 * The entries that begin a feed, from a list of feed entries in any order. Counting feeds
 * is counting these. Give it more than the day in question where there is more (the week a
 * screen already holds): a feed that began before midnight is then not counted again after it.
 */
export function feedStarts<T extends FeedLike>(feeds: readonly T[]): Set<T> {
  const timed = (e: T) => Number.isFinite(Date.parse(e.occurred_at ?? ""));
  // An entry with no time to go by is a feed of its own.
  const out = new Set<T>(feeds.filter((e) => !timed(e)));
  let end = -Infinity;
  // Two entries at the same instant go by id, as the database orders them (migration 7110), so
  // both name the same one as the feed's first.
  const id = (e: T) => String((e as { id?: unknown }).id ?? "");
  for (const e of feeds.filter(timed).sort((a, b) => Date.parse(a.occurred_at!) - Date.parse(b.occurred_at!) || (id(a) < id(b) ? -1 : id(a) > id(b) ? 1 : 0))) {
    const start = Date.parse(e.occurred_at!);
    if (start > end + SAME_FEED_MIN * 60_000) out.add(e);
    end = Math.max(end, feedEnd(e));
  }
  return out;
}

/** How many feeds a list of feed entries is. */
export function feedCount(feeds: readonly FeedLike[]): number {
  return feedStarts(feeds).size;
}
