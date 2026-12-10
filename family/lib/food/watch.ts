/**
 * The new-food watch (Mido, 6 December 2026: "After every kind of meal, for instance we started
 * zucchini, we need a quick and easy checklist to monitor any allergy reactions"): for 3 days in
 * the home's calendar after a food new to her log, a few checks and a short list of what to look
 * for. The rules are rows P30 to P34 of docs/HEALTH_CLAIMS.md.
 *
 * Nothing is stored at the start: a watch is worked out from her meal log every time a screen
 * draws it (its id is the first meal's entry id). What is stored is on her row,
 * `settings.food_watch` (migration 7210, `subject_food_watch_mark`): the times of the ticks
 * ("Nothing seen"), the record of each sign (for Undo and the stricter line), the first tick ever
 * (`since`) and the food keys a parent marked watched. A sign itself is the meal's reaction, timed
 * when it was seen (`reaction_seen`, lib/food/log.ts `reactionTime`).
 *
 * This file makes no health sentence: only state words ("Zucchini · watching", "Watching zucchini
 * · day 1 of 3"). The sheet's lines are made on the server by lib/food/guide.ts `watchSheet` and
 * arrive as a `WatchView`; the client files import only its types from here.
 *
 * Pure: imports lib/food/log.ts and lib/time.ts only, so the phone may load it.
 */
import { addDays, dayRange, fromLocalInput, ymdInZone } from "../time.ts";
import { foodKey, likeWord, reactionAfter, reactionLine, reactionWord, type FoodLog, type MealFact } from "./log.ts";

export const WATCH_DAYS = 3;
export const CHECK_AFTER_HOURS = 2;
export const EVENING_HOUR = 18;
export const EVENING_LAST_MEAL_HOUR = 14;
export const TICK_COVERS_HOURS = 24;
export const WATCH_KEEP_DAYS = 7;
export const SEEN_SHOWS_DAYS = 2;
export const UNDO_SECONDS = 30;

const H = 3_600_000;

/**
 * Words of a food's name that say how it is made, how much or which time, not what it is (rule 3
 * of the watch). lib/food/guide.ts's FILLER but "fingers", and a few more: "Zucchini (first time)"
 * and "Zucchini 2nd try" are both `zucchini`. No word that names a dish is dropped: "Fish sticks"
 * stays two words. Measures are dropped too ("Rice 50 g").
 */
export const WATCH_DROP_WORDS: ReadonlySet<string> = new Set([
  "and", "with", "the", "mash", "mashed", "puree", "pureed", "plain", "soft", "chopped", "stewed", "boiled", "hard", "cooked", "steamed", "baked",
  "a", "an", "some", "first", "taste", "little", "thinned", "strained", "minced", "scrambled", "grated", "toasted", "home", "made", "homemade",
  "thick", "time", "try", "again", "new", "bit", "bits", "bite", "bites",
  "w", "g", "gr", "kg", "mg", "ml", "oz", "gram", "grams", "tsp", "tbsp", "cup", "cups", "spoon", "spoons",
]);

/** The words that join two foods in one meal, as whole words: "and", "with", the Arabic "و" and "مع". */
const JOINS = new Set(["and", "with", "و", "مع"]);

export type CheckId = "2h" | "ev1" | "d2" | "d3";
export type SignRecord = { at: string; saved: string; by: string; short: string; value: string | null; line: string };
export type StoredWatch = { v: 1; since: string | null; active: Record<string, { ticks: string[]; signs: SignRecord[] }>; watched: string[] };

export type Watch = {
  /** The first meal's entry id. */
  id: string;
  subjectId: string;
  /** Its parts' keys, in the meal's order ("zucchini", "sweet potato"). */
  foods: string[];
  /** The first meal's time, and its home day (day 1). */
  t0: string;
  d1: string;
  /** The end of day 3 (midnight), and the watch's last moment: d3's check + 24 hours (18:00 on day 4). */
  end3: string;
  wEnd: string;
  /** The end of day 7: a re-watch of its parts waits until then, and so may "Mark as watched". */
  end7: string;
  /** Today's day of the watch, 1 to 3; null before or after. */
  day: 1 | 2 | 3 | null;
  /** It holds a new part (6a) or a part whose last watch was seen (6c): it moves the next new food's day. */
  holdsNew: boolean;
  /** Two or more of its parts were new at the meal. */
  twoNew: boolean;
  checks: { id: CheckId; opensAt: string; covered: boolean; missed: boolean }[];
  state: "running" | "ready" | "seen" | "lapsed" | "watched";
  /** The newest reaction timed inside its window: the word, the meal's food, when it was seen. */
  seen: { reaction: string; food: string; at: string } | null;
  /** Another watch's window meets this one's. */
  overlaps: boolean;
  lastTick: string | null;
  /** Now is inside its window (t0 to wEnd): a sign may be saved, and a tick. */
  open: boolean;
  /** The first meal's allergen, for `widenHolds`. */
  allergen: string | null;
};

/** One sign row of the sheet: its text (a sentence of P31, made by lib/food/guide.ts), its short words and the reaction it saves. */
export type SignRow = { id: "w1" | "w2" | "w3" | "w4" | "w5" | "w6" | "other"; text: string; short: string; value: string };

/** What the sheet draws, every word made on the server (lib/food/guide.ts `watchSheet`). */
export type WatchView = {
  id: string;
  /** The home's time zone, for the times the phone writes ("seen 19:00"). */
  tz: string;
  subjectId: string;
  /** The meal a sign is saved on: the newest running watch's first meal (rule 20). */
  signMealId: string;
  /** Its parts' keys, for "Mark as watched". */
  keys: string[];
  /** The first meal's time (ms) and the window's end (ms), for the phone's checks. */
  t0: number;
  wEnd: number;
  /** The first meal's time (ms) of every watch live with this one, itself included: a sign of the first 2 hours after any of them gets the stricter line. */
  t0s: number[];
  title: string;
  dayLine: string;
  /** The words used in a sign's line ("Rash after banana"). */
  foodsLine: string;
  ambulance: string;
  tel: string | null;
  twoFoods: string | null;
  /** The sign rows, until wEnd; null after. */
  signs: { firstHeading: string; first: SignRow[]; laterHeading: string; later: SignRow[]; other: SignRow } | null;
  missed: string | null;
  also: { words: string; id: string } | null;
  lastTick: string | null;
  reader: string;
  /** The pinned foot. */
  foot: { kind: "tick" } | { kind: "words"; words: string } | { kind: "ready"; words: string; note: string; mark: boolean } | { kind: "none" };
  /** The after-sign state's lines; `seen` is set when the watch is seen. */
  after: { stop: string; strict: string; again: string; anything: string; againShort: string; firstShorts: string[] };
  seen: { line: string; strict: boolean; again: boolean } | null;
  /** The last sign this person saved, for Undo (ms it reached the server). */
  undo: { saved: number } | null;
  may: { add: boolean; mark: boolean };
};

// ---- the words of a food ---------------------------------------------------------------------

/**
 * A food in parts (rule 3): split at "," "+" "&" "/" "w/" and the words "and", "with", "و",
 * "مع"; each piece in words (letters and marks, accents kept), less the drop words and any word
 * with a digit; a piece with no word left is dropped. A food with words and no part left is one
 * part, its key ("Mash", "🥒"); an empty food has none.
 */
export function foodParts(food: string): string[] {
  const key = foodKey(food);
  if (!key) return [];
  const pieces = key.replace(/(^|\s)w\//gu, "$1,").split(/[,+&/]/u);
  const out: string[] = [];
  for (const piece of pieces) {
    let words: string[] = [];
    const flush = () => {
      if (words.length > 0 && !out.some((p) => samePart(p, words.join(" ")))) out.push(words.join(" "));
      words = [];
    };
    for (const token of piece.split(/\s+/u)) {
      if (!token) continue;
      if (JOINS.has(token)) {
        flush();
        continue;
      }
      if (/\p{N}/u.test(token)) continue;
      for (const w of token.split(/[^\p{L}\p{M}]+/u)) if (w && !WATCH_DROP_WORDS.has(w)) words.push(w);
    }
    flush();
  }
  return out.length > 0 ? out : [key];
}

/** Two parts are the same food: as many words, each pair one word give or take its ending (rule 4). "sweet potato" is not "potato". */
export function samePart(a: string, b: string): boolean {
  const x = a.split(" ");
  const y = b.split(" ");
  return x.length === y.length && x.every((w, i) => likeWord(w, y[i]));
}

const hasPart = (list: string[], part: string) => list.some((p) => samePart(p, part));

/** Every part eaten in her log (meals not refused), worked out once per log. */
const EATEN = new WeakMap<FoodLog, string[]>();
function eatenParts(log: FoodLog): string[] {
  let e = EATEN.get(log);
  if (!e) {
    e = [];
    for (const m of log.facts ?? []) if (!m.refused) for (const p of foodParts(m.food)) if (!hasPart(e, p)) e.push(p);
    EATEN.set(log, e);
  }
  return e;
}

/** The parts of a food in no eaten meal of her log, nor in `also`. None unless her whole log was read with its meals. */
export function newParts(food: string, log: FoodLog, also: string[] = []): string[] {
  if (!log.complete || !log.facts) return [];
  const eaten = eatenParts(log);
  return foodParts(food).filter((p) => !hasPart(eaten, p) && !hasPart(also, p));
}

/** "zucchini", "zucchini and carrot", "chicken, rice and zucchini". */
export function foodsWords(foods: string[]): string {
  if (foods.length <= 1) return foods[0] ?? "";
  return `${foods.slice(0, -1).join(", ")} and ${foods[foods.length - 1]}`;
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// ---- time -------------------------------------------------------------------------------------

/** The wall clock's `hour`:00 on that home day, as the database reads it (`(d + time '18:00') at time zone`): on a clock-change day not midnight + 18 hours. */
const atHour = (ymd: string, hour: number, tz: string) => Date.parse(fromLocalInput(`${ymd}T${String(hour).padStart(2, "0")}:00`, tz));

/** The checks of a meal at `t0` (rule 11): 2 hours after, 18:00 that day for a meal by 14:00, 18:00 on days 2 and 3. */
export function checksOf(t0: string, tz: string): { id: CheckId; opensAt: string }[] {
  const t = Date.parse(t0);
  const d1 = ymdInZone(new Date(t), tz);
  const out: { id: CheckId; opensAt: string }[] = [{ id: "2h", opensAt: new Date(t + CHECK_AFTER_HOURS * H).toISOString() }];
  if (t <= atHour(d1, EVENING_LAST_MEAL_HOUR, tz)) out.push({ id: "ev1", opensAt: new Date(atHour(d1, EVENING_HOUR, tz)).toISOString() });
  out.push({ id: "d2", opensAt: new Date(atHour(addDays(d1, 1), EVENING_HOUR, tz)).toISOString() });
  out.push({ id: "d3", opensAt: new Date(atHour(addDays(d1, 2), EVENING_HOUR, tz)).toISOString() });
  return out;
}

/** The window of a meal: day 1, the end of day 3, the last moment (d3's check + 24 h), the end of day 7. */
function windowOf(t0: number, tz: string) {
  const d1 = ymdInZone(new Date(t0), tz);
  const end3 = Date.parse(dayRange(addDays(d1, WATCH_DAYS), tz).from);
  const wEnd = atHour(addDays(d1, WATCH_DAYS - 1), EVENING_HOUR, tz) + TICK_COVERS_HOURS * H;
  const end7 = Date.parse(dayRange(addDays(d1, WATCH_KEEP_DAYS), tz).from);
  return { d1, end3, wEnd, end7 };
}

// ---- what is stored ----------------------------------------------------------------------------

const isTime = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** `settings.food_watch` read tolerantly: anything that is not what the function writes reads as empty, item by item. */
export function readWatch(settings: unknown): StoredWatch {
  const raw = obj(settings) && obj(settings.food_watch) ? settings.food_watch : {};
  const active: StoredWatch["active"] = {};
  if (obj(raw.active)) {
    for (const [id, a] of Object.entries(raw.active)) {
      if (!obj(a)) continue;
      const ticks = Array.isArray(a.ticks) ? a.ticks.filter(isTime) : [];
      const signs = Array.isArray(a.signs)
        ? a.signs.filter((x): x is Record<string, unknown> => obj(x) && isTime(x.at)).map((x) => ({
            at: x.at as string,
            saved: isTime(x.saved) ? x.saved : (x.at as string),
            by: typeof x.by === "string" ? x.by : "",
            short: typeof x.short === "string" ? x.short : "",
            value: typeof x.value === "string" ? x.value : null,
            line: typeof x.line === "string" ? x.line : "",
          }))
        : [];
      active[id] = { ticks, signs };
    }
  }
  const watched = Array.isArray(raw.watched) ? [...new Set(raw.watched.filter((k): k is string => typeof k === "string" && k.trim() !== "").map((k) => foodKey(k)))] : [];
  return { v: 1, since: isTime(raw.since) ? raw.since : null, active, watched };
}

// ---- the watches -------------------------------------------------------------------------------

/** The words of the health card's Allergies line, for rule 36. */
export function cardWordsOf(card: unknown): string[] {
  return typeof card === "string" ? foodParts(card).flatMap((p) => p.split(" ")) : [];
}

/** A reaction on record meets this part: on a meal whose food holds it. */
function reactionMeets(log: FoodLog, part: string): boolean {
  return log.reactions.some((r) => hasPart(foodParts(r.food), part));
}
const cardMeets = (part: string, card: string[]) => part.split(" ").some((w) => card.some((c) => likeWord(w, c)));

/**
 * A sign (a reaction with `reaction_seen`) seen inside the window of a meal that held this part,
 * whatever meal it was saved on (rule 20 saves it on the newest live watch's meal): it counts
 * against the part as rule 19 says, also after the part was marked watched.
 */
function signInWindow(log: FoodLog, part: string, tz: string): boolean {
  const facts = log.facts ?? [];
  const signs = facts.filter((m) => m.signed && m.reaction);
  if (signs.length === 0) return false;
  return facts.some((m) => {
    if (m.refused || !hasPart(foodParts(m.food), part)) return false;
    const end = windowOf(m.t, tz).wEnd;
    return signs.some((s) => s.rt >= m.t && s.rt < end);
  });
}

/** A part is watched: its key is stored, no reaction on record meets it, and no sign was seen inside a watch of it. */
const partWatched = (part: string, stored: StoredWatch, log: FoodLog, tz: string) => hasPart(stored.watched, part) && !reactionMeets(log, part) && !signInWindow(log, part, tz);

/** A watch window for the holds: its first meal and when its window ends. */
export type HoldWindow = Pick<Watch, "id" | "t0" | "wEnd">;

type Built = { meal: MealFact; parts: string[]; holdsNew: boolean; twoNew: boolean; t0: number; d1: string; end3: number; wEnd: number; end7: number };

/**
 * The watches of her log (rules 5 to 21, 35, 36), worked out from her meals and her row. The
 * meals are walked oldest first; each meal not refused and eaten before the first birthday
 * starts a watch of the parts that need one: a new part; in a meal of two or more parts, a
 * known part (eaten, not watched); a part whose last watch was seen. A watch of a part blocks a
 * new one from its start to the end of its day 7, unless it was seen: from time and meals only,
 * never from ticks, so pruned ticks change nothing. Ticks, signs and the parent's mark decide the
 * state only. Returned: the watches whose day 1 is within the last 7 days, oldest first.
 */
/**
 * Every watch window the log holds, however old (the loop behind `watchesOf`). `watchesOf` keeps
 * the last WATCH_KEEP_DAYS of them to show; the holds of rule 19 (`widenHolds`) need them all.
 */
function buildWatches(log: FoodLog, stored: StoredWatch, tz: string, opts: { firstBirthday?: string | null } = {}): Built[] {
  if (!log.complete || !log.facts) return [];
  const facts = log.facts;
  const reactions = facts.filter((m) => m.reaction);
  // A reaction inside [from, to) as of the moment `at` (ms).
  const reactedIn = (from: number, to: number, by: number) => reactions.some((r) => r.rt >= from && r.rt < to && r.rt <= by);
  const eaten: string[] = [];
  const built: Built[] = [];
  const lastOf = (part: string) => {
    for (let i = built.length - 1; i >= 0; i--) if (hasPart(built[i].parts, part)) return built[i];
    return null;
  };
  const birthday = opts.firstBirthday ?? null;
  for (const m of facts) {
    if (m.refused) continue;
    const parts = foodParts(m.food);
    const young = !birthday || ymdInZone(new Date(m.t), tz) < birthday;
    if (young && parts.length > 0) {
      const need: string[] = [];
      let fresh = 0;
      let again = false;
      for (const p of parts) {
        const last = lastOf(p);
        const lastSeen = !!last && reactedIn(last.t0, last.wEnd, m.t);
        if (last && !lastSeen && m.t < last.end7) continue;
        const isNew = !hasPart(eaten, p);
        if (isNew) {
          need.push(p);
          fresh += 1;
        } else if (lastSeen) {
          need.push(p);
          again = true;
        } else if (!partWatched(p, stored, log, tz) && parts.length >= 2) need.push(p);
      }
      if (need.length > 0) {
        const w = windowOf(m.t, tz);
        built.push({ meal: m, parts: need, holdsNew: fresh > 0 || again, twoNew: fresh >= 2, t0: m.t, ...w });
      }
    }
    for (const p of parts) if (!hasPart(eaten, p)) eaten.push(p);
  }

  return built;
}

/** Every watch window, settled or shown or not, as `widenHolds` reads them (rule 19). */
export function holdWindows(log: FoodLog, stored: StoredWatch, tz: string, opts: { firstBirthday?: string | null } = {}): HoldWindow[] {
  return buildWatches(log, stored, tz, opts).map((b) => ({ id: b.meal.id, t0: b.meal.at, wEnd: new Date(b.wEnd).toISOString() }));
}

export function watchesOf(log: FoodLog, stored: StoredWatch, subjectId: string, today: string, tz: string, now: number, opts: { cardWords?: string[]; firstBirthday?: string | null } = {}): Watch[] {
  if (!log.complete || !log.facts) return [];
  const facts = log.facts;
  const reactions = facts.filter((m) => m.reaction);
  const built = buildWatches(log, stored, tz, opts);
  // Signs kept in the row's settings, on meals that still carry a reaction.
  const withReaction = new Map(reactions.map((m) => [m.id, m]));
  const signsSaved = Object.entries(stored.active).flatMap(([mealId, a]) => {
    const m = withReaction.get(mealId);
    return m ? a.signs.map((x) => ({ t: Date.parse(x.at), reaction: x.value ?? m.reaction, food: m.food })).filter((x) => Number.isFinite(x.t)) : [];
  });
  const keep = built.filter((b) => b.d1 >= addDays(today, -(WATCH_KEEP_DAYS - 1)));
  const out: Watch[] = keep.map((b) => {
    const entry = stored.active[b.meal.id] ?? { ticks: [], signs: [] };
    const ticks = entry.ticks.map((x) => Date.parse(x)).sort((x, y) => x - y);
    const since = stored.since ? Date.parse(stored.since) : null;
    const checks = checksOf(b.meal.at, tz).map((c) => {
      const opens = Date.parse(c.opensAt);
      const covered = ticks.some((t) => t >= opens && t - opens < TICK_COVERS_HOURS * H) || (since !== null && opens < since && ticks.some((t) => t >= since && t >= opens));
      const missed = !covered && since !== null && opens >= since && now >= opens + TICK_COVERS_HOURS * H;
      return { id: c.id, opensAt: c.opensAt, covered, missed };
    });
    // The latest thing seen in the window: a reaction's own time, or a later sign saved on a meal
    // that already had one (the database keeps the first `reaction_seen.at` and the later sign only
    // in the stored signs), so the wait after it (`nextNewFood`) runs from the latest.
    const inWindow = [
      ...reactions.map((r) => ({ t: r.rt, reaction: r.reaction, food: r.food })),
      ...signsSaved.map((x) => ({ t: x.t, reaction: x.reaction, food: x.food })),
    ].filter((r) => r.t >= b.t0 && r.t < b.wEnd && r.t <= now).sort((x, y) => y.t - x.t);
    const seen = inWindow.length > 0 ? { reaction: inWindow[0].reaction, food: inWindow[0].food, at: new Date(inWindow[0].t).toISOString() } : null;
    const allWatched = b.parts.every((p) => partWatched(p, stored, log, tz));
    const allCovered = checks.every((c) => c.covered);
    const noneMet = !b.parts.some((p) => reactionMeets(log, p));
    let state: Watch["state"];
    if (seen) state = "seen";
    else if (allWatched && now >= b.end3) state = "watched";
    else if (now < b.end3) state = "running";
    else if (allCovered && noneMet && now < b.end7) state = "ready";
    else if (now < b.wEnd && !allCovered) state = "running";
    else state = "lapsed";
    const n = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${b.d1}T00:00:00Z`)) / 86_400_000) + 1;
    return {
      id: b.meal.id,
      subjectId,
      foods: b.parts,
      t0: b.meal.at,
      d1: b.d1,
      end3: new Date(b.end3).toISOString(),
      wEnd: new Date(b.wEnd).toISOString(),
      end7: new Date(b.end7).toISOString(),
      day: n >= 1 && n <= WATCH_DAYS ? (n as 1 | 2 | 3) : null,
      holdsNew: b.holdsNew,
      twoNew: b.twoNew,
      checks,
      state,
      seen,
      overlaps: false,
      lastTick: ticks.length > 0 ? new Date(ticks[ticks.length - 1]).toISOString() : null,
      open: now >= b.t0 && now < b.wEnd,
      allergen: b.meal.allergen,
    };
  });
  for (const w of out) {
    const a0 = Date.parse(w.t0);
    const a1 = Date.parse(w.wEnd);
    w.overlaps = out.some((o) => o !== w && Date.parse(o.t0) < a1 && Date.parse(o.wEnd) > a0);
  }
  // Rule 36 (`opts.cardWords`) changes no state: a part the card names runs and shows as any other, and only "Mark as watched" and the pill are left out (`cardNames`, `isWatched`).
  return out;
}

/** A part the health card's Allergies line names (rule 36): no "Mark as watched", no "watched 3 days". */
export function cardNames(w: Pick<Watch, "foods">, cardWords: string[]): boolean {
  return w.foods.some((p) => cardMeets(p, cardWords));
}

const isLive = (w: Watch) => w.open && (w.state === "running" || w.state === "ready" || w.state === "seen");

/** The meal a sign is saved on (rule 20): the newest live watch's first meal; null when none is live. */
export function signMealId(watches: Watch[]): string | null {
  const live = watches.filter(isLive).sort((a, b) => Date.parse(b.t0) - Date.parse(a.t0));
  return live[0]?.id ?? null;
}

/** The watches live at the same time as this one, itself included, newest first (for the after-sign line). */
export function liveWith(w: Watch, watches: Watch[]): Watch[] {
  return watches.filter((o) => o === w || (isLive(o) && o.overlaps && Date.parse(o.t0) < Date.parse(w.wEnd) && Date.parse(o.wEnd) > Date.parse(w.t0))).sort((a, b) => Date.parse(b.t0) - Date.parse(a.t0));
}

/** The short words of the sign rows that are signs of the first 2 hours (P31). */
export const FIRST_SHORTS = ["rash", "swollen face", "being sick"] as const;
/** What each row saves (P31). */
export const SIGN_VALUES: Record<string, string> = { rash: "Rash", "swollen face": "Swelling", "being sick": "Vomiting", "being sick again": "Vomiting", "loose stool": "Other", eczema: "Rash", "another sign": "Other" };

/**
 * The stricter after-sign line holds (P33): a sign of the first 2 hours seen within 2 hours of
 * the meal, or two signs of different kinds within 2 hours of each other. Read from the sign
 * records of every watch's meal, timed inside this watch's window.
 */
export function strictAfterSign(w: Watch, stored: StoredWatch): boolean {
  const t0 = Date.parse(w.t0);
  const end = Date.parse(w.wEnd);
  const signs = Object.values(stored.active)
    .flatMap((a) => a.signs)
    .map((s) => ({ t: Date.parse(s.at), short: s.short }))
    .filter((s) => s.t >= t0 && s.t < end)
    .sort((a, b) => a.t - b.t);
  if (signs.some((s) => (FIRST_SHORTS as readonly string[]).includes(s.short) && s.t <= t0 + CHECK_AFTER_HOURS * H)) return true;
  return signs.some((a, i) => signs.slice(i + 1).some((b) => b.t - a.t <= CHECK_AFTER_HOURS * H && (SIGN_VALUES[a.short] ?? a.short) !== (SIGN_VALUES[b.short] ?? b.short)));
}

/**
 * Rule 19: a reaction that carries a sign (`reaction_seen`) also counts against the first meal
 * of every watch whose window holds its time, settled or not. A second pass over the log, so
 * lib/food/log.ts needs no watch code.
 */
export function widenHolds(log: FoodLog, watches: HoldWindow[]): FoodLog {
  if (!log.facts || watches.length === 0) return log;
  const byId = new Map(log.facts.map((m) => [m.id, m]));
  let changed = false;
  const reactions = log.reactions.map((r) => {
    const fact = byId.get(r.entryId);
    if (!fact?.signed) return r;
    const add = watches.filter((w) => w.id !== r.entryId && fact.rt >= Date.parse(w.t0) && fact.rt < Date.parse(w.wEnd)).map((w) => byId.get(w.id)).filter((m): m is MealFact => !!m);
    const also = [...r.also];
    for (const m of add) if (!also.some((a) => foodKey(a.food) === foodKey(m.food))) also.push({ food: m.food, allergen: m.allergen });
    if (also.length === r.also.length) return r;
    changed = true;
    return { ...r, also };
  });
  return changed ? { ...log, reactions } : log;
}

/** A check of this watch is open now: opened, not covered, not missed, and inside the window. */
export function openCheck(w: Watch, now: number): Watch["checks"][number] | null {
  if (now >= Date.parse(w.wEnd)) return null;
  return w.checks.filter((c) => Date.parse(c.opensAt) <= now && !c.covered && !c.missed && now < Date.parse(c.opensAt) + TICK_COVERS_HOURS * H).sort((a, b) => Date.parse(a.opensAt) - Date.parse(b.opensAt))[0] ?? null;
}

/** A running watch still has something to say: day 3 is not over, or a check is open (after day 3, only d3's can be). */
const stillRunning = (w: Watch, now: number) => w.state === "running" && w.open && (now < Date.parse(w.end3) || !!openCheck(w, now));

/**
 * One watch for a line (Home's `w-watch`, Meals' row): the running watch whose open check opened
 * first, else the newest running one; on Meals, else the oldest ready one. After day 3 a running
 * watch counts only while its last check is open: with every check done or missed it says nothing.
 */
export function pickWatch(watches: Watch[], place: "home" | "meals", now: number): Watch | null {
  const running = watches.filter((w) => stillRunning(w, now));
  const due = running.map((w) => ({ w, c: openCheck(w, now) })).filter((x) => x.c).sort((a, b) => Date.parse(a.c!.opensAt) - Date.parse(b.c!.opensAt));
  if (due.length > 0) return due[0].w;
  if (running.length > 0) return [...running].sort((a, b) => Date.parse(b.t0) - Date.parse(a.t0))[0];
  if (place === "meals") return watches.filter((w) => w.state === "ready").sort((a, b) => Date.parse(a.t0) - Date.parse(b.t0))[0] ?? null;
  return null;
}

/** The oldest ready watch (Home's `w-ready`), never one of a food the health card's Allergies line names (rule 36). */
export function readyWatch(watches: Watch[], cardWords: string[] = []): Watch | null {
  return watches.filter((w) => w.state === "ready" && !cardNames(w, cardWords)).sort((a, b) => Date.parse(a.t0) - Date.parse(b.t0))[0] ?? null;
}

/** The newest seen watch whose reaction was seen today or yesterday (Home's `w-seen`); for one sign in two watches, the newer food's (the one it was saved on, rule 20). */
export function seenWatch(watches: Watch[], today: string, tz: string): Watch | null {
  const from = addDays(today, -(SEEN_SHOWS_DAYS - 1));
  return watches.filter((w) => w.state === "seen" && w.seen && ymdInZone(new Date(w.seen.at), tz) >= from).sort((a, b) => Date.parse(b.seen!.at) - Date.parse(a.seen!.at) || Date.parse(b.t0) - Date.parse(a.t0))[0] ?? null;
}

/**
 * The first day a new food may start (rule 31): the latest of today, the day after day 3 of every
 * watch that holds a new part (not a re-watch of a known food), and 3 days after the day a
 * reaction was seen in a watch. `afterReaction` while that last holds.
 */
export function nextNewFood(watches: Watch[], today: string, tz = "UTC"): { day: string; afterReaction: boolean } {
  let day = today;
  let afterReaction = false;
  for (const w of watches) {
    if (w.state === "seen" && w.seen) {
      const until = addDays(ymdInZone(new Date(w.seen.at), tz), WATCH_DAYS);
      if (until > day) day = until;
      if (today < until) afterReaction = true;
    } else if (w.holdsNew) {
      const after = addDays(w.d1, WATCH_DAYS);
      if (after > day) day = after;
    }
  }
  return { day, afterReaction };
}

/** Rule 33: every part of the food is watched, no reaction on record meets it, no sign was seen inside a watch of it, and the card's line does not name it. */
export function isWatched(food: string, stored: StoredWatch, log: FoodLog, cardWords: string[], tz = "UTC"): boolean {
  const parts = foodParts(food);
  return parts.length > 0 && parts.every((p) => partWatched(p, stored, log, tz) && !cardMeets(p, cardWords));
}

/** Home's line: "Zucchini · check due" while a check is open, else "Zucchini · watching". */
export function homeLine(w: Watch, now: number): string {
  return `${cap(foodsWords(w.foods))} · ${openCheck(w, now) ? "check due" : "watching"}`;
}

/**
 * Meals' row: "Watching zucchini · day 1 of 3"; after day 3 with d3 open "Zucchini: one check
 * left"; ready "Zucchini: watched 3 days, nothing logged", or "Zucchini: checks done" for a food the
 * health card's Allergies line names (rule 36); null otherwise.
 */
export function mealsLine(w: Watch, now: number, cardWords: string[] = []): string | null {
  const foods = foodsWords(w.foods);
  if (w.state === "ready") return cardNames(w, cardWords) ? `${cap(foods)}: checks done` : `${cap(foods)}: watched 3 days, nothing logged`;
  if (w.state !== "running") return null;
  if (now < Date.parse(w.end3) && w.day) return `Watching ${foods} · day ${w.day} of 3`;
  return openCheck(w, now) ? `${cap(foods)}: one check left` : null;
}

/** The reaction's line for a seen watch: "Rash after zucchini", or with others live at the time "Rash, while watching egg and zucchini". */
export function seenWords(w: Watch, watches: Watch[]): string {
  const word = reactionWord(w.seen?.reaction ?? "");
  const live = liveWith(w, watches);
  if (live.length > 1) return `${word}, while watching ${foodsWords(live.flatMap((o) => o.foods))}`;
  return `${word} after ${foodsWords(w.foods)}`;
}

/** The same with its day, as the card says it: "Rash after zucchini, today", "Rash, while watching egg and zucchini, Tuesday". */
export function seenLine(w: Watch, watches: Watch[], today: string, tz: string): string {
  if (!w.seen) return "";
  const r = { reaction: w.seen.reaction, food: foodsWords(w.foods), at: w.seen.at };
  return seenWords(w, watches) + reactionLine(r, today, tz).slice(reactionAfter(r).length);
}
