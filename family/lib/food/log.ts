/**
 * Her meal log, read as facts: every food that was logged and how often, every allergen, every
 * reaction. "{Name}'s foods", the plan's "logged" and Log it all read it from here. It holds
 * only what the family logged and says nothing about what to do with it.
 *
 * One wording rule for whoever shows these: the word is always "logged". The log is what was
 * typed: a food typed another way, or an allergen left at "None", was eaten and is not in it.
 *
 * Pure: relative imports only, so the unit tests load it on its own.
 */
import type { MealRow } from "../food-day.ts";
import { addDays, dateWords, dayRange, fmtDate, ymdInZone } from "../time.ts";

/** A meal as the log's select returns it (id, occurred_at, payload): the card's row, with the entry's id. */
export type LogMeal = MealRow & { id: string };

export interface LoggedFood {
  /** `foodKey` of the food: what makes two meals the same food. */
  key: string;
  /** The food as it was last typed. */
  food: string;
  times: number;
  /** Of those, the meals that are clean (`cleanMeal`). */
  cleanTimes: number;
  firstAt: string;
  lastAt: string;
  /** How much, on the newest meal of this food; null when that meal does not say. */
  lastAmount: string | null;
  /** The allergen on the newest meal of this food; null for none. */
  allergen: string | null;
  /** Every allergen a meal of this food was logged with, each once, oldest first: also on a reaction older than the meals read. */
  allergens: string[];
  /** A reaction after this food is on record, ever: whatever was logged since. */
  reacted: boolean;
  /** How many of its meals she refused ("How it went", migration 7145). A refusal holds nothing back. */
  refused: number;
  /** Its newest meal was refused. */
  lastRefused: boolean;
  /** Her tummy after its meals, each answer once with how often, in the order first logged ("Gas" twice). Not a reaction. */
  tummy: { word: string; times: number }[];
}

export interface LoggedAllergen {
  allergen: string;
  times: number;
  cleanTimes: number;
  firstAt: string;
  lastAt: string;
  lastCleanAt: string | null;
  /** A reaction after a meal with this allergen is on record, ever. */
  reacted: boolean;
  /**
   * The foods it was saved with, the one eaten last at the end, each as last typed (a meal she
   * refused is left out: it is in `times`, not here, so it never puts the allergen in her log): how many
   * meals, how many of them clean, and when the first was. The guide reads the names
   * (lib/food/guide.ts `allergenIn`): a meal of "Egg yolk" saved with Egg does not count egg as
   * tried, and the first whole egg after it is still a first taste on its day. A meal with no
   * food is "".
   */
  savedWith: { food: string; times: number; cleanTimes: number; firstAt: string }[];
}

export interface LoggedReaction {
  entryId: string;
  /** The food as typed; "" for a meal logged with no food. */
  food: string;
  allergen: string | null;
  reaction: string;
  at: string;
  /** No clean meal of the same food since. A meal with no food stays open. */
  open: boolean;
  /**
   * The other meals that had not settled when it came, oldest first (`foodLog`): a reaction
   * logged as its own entry, or on the next meal, counts against each of them for the guide's
   * rules (lib/food/guide.ts). Only among the meals read.
   */
  also: { food: string; allergen: string | null }[];
}

/**
 * One meal read, for the new-food watch (lib/food/watch.ts), oldest first: its id, its time (and
 * as ms), its food as typed, its allergen, whether she refused it, its reaction ("" for none),
 * the reaction's time (`reactionTime`, ms) and whether a sign from the watch is on it
 * (`reaction_seen`).
 */
export type MealFact = { id: string; at: string; t: number; food: string; allergen: string | null; refused: boolean; reaction: string; rt: number; signed: boolean };

export interface FoodLog {
  /** Newest first. Only foods among `meals`: past the cap, the counts are of the meals read. */
  foods: LoggedFood[];
  /** Newest first. Only what was logged; never "None". */
  allergens: LoggedAllergen[];
  /** Newest first. Every reaction on record, also one older than the meals read. */
  reactions: LoggedReaction[];
  /** How many meals were read. */
  meals: number;
  /** Her whole log was read (fewer meals than the cap). */
  complete: boolean;
  /** The meals read, oldest first, for the new-food watch. Optional: a log built by hand has none, and then no watch starts. */
  facts?: MealFact[];
}

/** What the Meal entry stores for "no allergen" and "no reaction". */
export const NONE = "None";

/**
 * A meal counts as eaten with no reaction only once this many of the home's days have passed.
 * It is saved at the moment of feeding, before a reaction can show, so a meal of today proves
 * nothing yet.
 */
export const CLEAN_AFTER_DAYS = 1;
/**
 * And only once it is this many hours old (row P10 of docs/HEALTH_CLAIMS.md): a day and
 * a night, so a meal late in the evening is not clean at midnight. A meal exactly this old
 * counts.
 */
export const CLEAN_AFTER_HOURS = 12;

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const isNone = (v: string) => !v || v.toLowerCase() === NONE.toLowerCase();

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * When a meal's reaction was seen: `reaction_seen.at` (a sign saved from the new-food watch,
 * migration 7200) when the meal has a reaction and that value is a time at or after the meal's
 * own and not after `now` (ms); else the meal's time. The one reading of it: her log, the food
 * card (lib/food-day.ts) and the doctor's printout ask this.
 */
export function reactionTime(payload: Record<string, unknown> | null | undefined, mealAt: string, now: number): string {
  const seen = isObj(payload) && isObj(payload.reaction_seen) ? payload.reaction_seen.at : undefined;
  const r = isObj(payload) ? text(payload.reaction) : "";
  if (isNone(r) || typeof seen !== "string") return mealAt;
  const at = Date.parse(seen);
  const meal = Date.parse(mealAt);
  if (!Number.isFinite(at) || !Number.isFinite(meal) || at < meal || (Number.isFinite(now) && at > now)) return mealAt;
  return seen;
}

/**
 * A meal's payload as the full edit form saves it, with the sign's record kept (`reaction_seen`):
 * the form drops every key it does not show, and the database refuses an edit that would drop a
 * sign (migration 7200, "This meal changed since it was opened."). Kept whatever the reaction
 * became: on an edit to None the database lets it go itself.
 */
export function keepReactionSeen(before: Record<string, unknown> | null | undefined, after: Record<string, unknown>): Record<string, unknown> {
  if (!isObj(before) || !("reaction_seen" in before)) return after;
  // Also on an edit to None: the database's guard (migration 7200) refuses a save whose
  // reaction_seen differs from the row's, and itself drops it when the reaction is None.
  return { ...after, reaction_seen: before.reaction_seen };
}

/** One whole word, give or take its ending: "carrot" and "carrots", "tomato" and "tomatoes", "strawberry" and "strawberries", "egg" and "eggy". Not "pea" and "pear", nor "corn" and "coriander". */
export function likeWord(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return ["", "s", "es", "y"].some((end) => long === short + end) || (short.endsWith("y") && long === `${short.slice(0, -1)}ies`);
}

/** What makes two meals the same food: lower case, trimmed, spaces joined. No guessing: "lentil" is not "lentils". */
export function foodKey(food: string): string {
  return (typeof food === "string" ? food : "").normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * The foods she has had that what is being typed may mean (the meal box, migration 7130
 * `meal_foods`): "zucc" offers "Zucchini" before it saves as a new name. From two letters on;
 * a food whose name starts with it first, then one with a word that does, newest first within
 * each, at most `max`. Nothing when the box already says a food she has had (case and spaces
 * aside): there is nothing to suggest.
 */
export function foodMatches(typed: string, known: string[], max = 3): string[] {
  const k = foodKey(typed);
  if (k.length < 2) return [];
  const seen = new Set<string>();
  const starts: string[] = [];
  const words: string[] = [];
  for (const food of known) {
    const fk = foodKey(food);
    if (!fk || seen.has(fk)) continue;
    seen.add(fk);
    if (fk === k) return [];
    if (fk.startsWith(k)) starts.push(food);
    else if (fk.split(" ").some((w) => w.startsWith(k))) words.push(food);
  }
  return [...starts, ...words].slice(0, max);
}

/** The food a meal was logged with, as typed (spaces joined); "" for a meal with no food. */
export function foodOf(meal: MealRow): string {
  return text(meal.payload.food).replace(/\s+/g, " ");
}

/** The meal word a meal was logged with ("Lunch"); "" where the home's meals have none. */
export function mealWord(meal: MealRow): string {
  return text(meal.payload.which);
}

/** A meal row's first line: the food, else the meal word, else "Meal". */
export function mealTitle(meal: MealRow): string {
  return foodOf(meal) || mealWord(meal) || "Meal";
}

/** The reaction a meal was logged with ("Rash"); "" for none. */
export function reactionOf(meal: MealRow): string {
  const r = text(meal.payload.reaction);
  return isNone(r) ? "" : r;
}

/**
 * The first instant too new to be clean: the earlier of the start of today on the home's
 * calendar (the same line the Meals screen draws between today's meals and yesterday's,
 * `dayRange`) and `CLEAN_AFTER_HOURS` before `now` (one millisecond on, so a meal exactly that
 * old counts). No day or no clock to hold it against: nothing is clean.
 */
function cleanBefore(today: string, tz: string, now: number): number {
  if (!YMD.test(today) || !Number.isFinite(now)) return -Infinity;
  return Math.min(Date.parse(dayRange(addDays(today, 1 - CLEAN_AFTER_DAYS), tz).from), now - CLEAN_AFTER_HOURS * 3_600_000 + 1);
}

/** "How it went" (migration 7145): the answer that says she would not eat it. */
export const REFUSED = "Refused";

/**
 * Nothing of it was eaten: logged, and proof of nothing. A meal she refused ("How it went",
 * migration 7145), or one whose `eaten` says None (the "How much was eaten" answer a toddler's
 * meal gains with step 2's second half, docs/ages-step2; no meal has it yet). Never a reaction:
 * a refusal holds nothing back.
 */
const untouched = (meal: MealRow) => text(meal.payload.eaten).toLowerCase() === "none" || refusedMeal(meal);

/** She refused this meal ("How it went": Refused). */
export function refusedMeal(meal: MealRow): boolean {
  return text(meal.payload.went).toLowerCase() === REFUSED.toLowerCase();
}

/** Her tummy after the meal ("Tummy after", migration 7145): "Gas", "Tummy ache"…; "" for None or no answer. Not a reaction. */
export function tummyOf(meal: MealRow): string {
  const t = text(meal.payload.tummy);
  return isNone(t) ? "" : t;
}

function isClean(meal: MealRow, before: number): boolean {
  return !reactionOf(meal) && !untouched(meal) && Date.parse(meal.occurred_at) < before;
}

/**
 * A clean meal: its reaction is None, its home day is before `today` (the home's date,
 * YYYY-MM-DD), and it is at least `CLEAN_AFTER_HOURS` old at `now` (ms). A meal at 22:30
 * yesterday is not clean at 08:00 today, and is at 11:00. A meal saved a minute ago is not one,
 * whatever it says; nor is one logged as not eaten at all.
 */
export function cleanMeal(meal: MealRow, today: string, tz: string, now: number): boolean {
  return isClean(meal, cleanBefore(today, tz, now));
}

/** One meal, read once: its time as a number, its food and key, what it says. */
type Read = { id: string; at: string; t: number; rt: number; rtAt: string; signed: boolean; food: string; key: string; allergen: string | null; amount: string | null; reaction: string; clean: boolean; refused: boolean; tummy: string };

/** The allergen as the Meal entry spells it ("egg" reads "Egg"); null for none. One it does not list is kept as logged. */
function allergenReader(options: string[]): (v: unknown) => string | null {
  const spelt = new Map<string, string>();
  for (const o of options) if (typeof o === "string" && !isNone(o.trim())) spelt.set(o.trim().toLowerCase(), o.trim());
  return (v) => {
    const a = text(v);
    return isNone(a) ? null : (spelt.get(a.toLowerCase()) ?? a);
  };
}

/** A reaction looks back no further than this for meals that had not settled: a meal settles within a day and a night. */
const SETTLE_MAX_MS = 48 * 3_600_000;

/**
 * Her log, from the two selects of lib/server/meals.ts.
 *
 * `meals` is the newest meals, at most the cap. `reactionRows` is every meal of hers with a
 * reaction, read only when `meals` came back full (else pass []): a child past the cap must
 * not lose an old reaction. `reactions` and every `reacted` are built from both; the counts
 * are of `meals` alone. Each reaction also names the meals that had not settled when it came
 * (`also`: P10's day and night, asked of the reaction's time); `reacted` stays as it was
 * saved. `allergenOptions` is the Meal entry's own "Allergen in it" answers.
 * `today` is the home's date, `tz` its timezone and `now` the clock (ms), for what is clean
 * (`cleanMeal`).
 */
const withAllergen = (list: string[], allergen: string | null) => (allergen && !list.some((a) => a.toLowerCase() === allergen.toLowerCase()) ? [...list, allergen] : list);

export function foodLog(meals: LogMeal[], reactionRows: LogMeal[], allergenOptions: string[], today: string, tz: string, now: number, opts: { complete: boolean }): FoodLog {
  const before = cleanBefore(today, tz, now);
  const allergenOf = allergenReader(allergenOptions);
  const seen = new Set<string>();
  // Each meal once, whichever select brought it.
  const read = (rows: LogMeal[]): Read[] => {
    const out: Read[] = [];
    for (const m of rows) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      const t = Date.parse(m.occurred_at);
      const food = foodOf(m);
      // The reaction's own time: when a sign from the new-food watch says it was seen, else the meal's.
      const rtAt = reactionTime(m.payload, m.occurred_at, now);
      const rt = Date.parse(rtAt);
      // A time that cannot be read sorts as the oldest: a reaction is never dropped for it.
      out.push({ id: m.id, at: m.occurred_at, t: Number.isFinite(t) ? t : 0, rt: Number.isFinite(rt) ? rt : Number.isFinite(t) ? t : 0, rtAt, signed: !!reactionOf(m) && isObj(m.payload.reaction_seen), food, key: foodKey(food), allergen: allergenOf(m.payload.allergen), amount: text(m.payload.amount) || null, reaction: reactionOf(m), clean: isClean(m, before), refused: refusedMeal(m), tummy: tummyOf(m) });
    }
    return out;
  };
  const counted = read(meals).sort((a, b) => a.t - b.t);
  // Reactions older than the meals read: they count for `reactions` and `reacted`, never for a count.
  const older = read(reactionRows).filter((m) => m.reaction);

  const foods = new Map<string, LoggedFood & { t: number }>();
  const allergens = new Map<string, LoggedAllergen & { t: number }>();
  const lastClean = new Map<string, number>();
  for (const m of counted) {
    if (m.key) {
      const f = foods.get(m.key) ?? { key: m.key, food: m.food, times: 0, cleanTimes: 0, firstAt: m.at, lastAt: m.at, lastAmount: null, allergen: null, allergens: [], reacted: false, refused: 0, lastRefused: false, tummy: [], t: m.t };
      const tummy = !m.tummy ? f.tummy : f.tummy.some((x) => x.word.toLowerCase() === m.tummy.toLowerCase())
        ? f.tummy.map((x) => (x.word.toLowerCase() === m.tummy.toLowerCase() ? { ...x, times: x.times + 1 } : x))
        : [...f.tummy, { word: m.tummy, times: 1 }];
      foods.set(m.key, { ...f, food: m.food, times: f.times + 1, refused: f.refused + (m.refused ? 1 : 0), lastRefused: m.refused, tummy, cleanTimes: f.cleanTimes + (m.clean ? 1 : 0), lastAt: m.at, lastAmount: m.amount, allergen: m.allergen, allergens: withAllergen(f.allergens, m.allergen), reacted: f.reacted || !!m.reaction, t: m.t });
      if (m.clean) lastClean.set(m.key, m.t);
    }
    if (m.allergen) {
      const k = m.allergen.toLowerCase();
      const a = allergens.get(k) ?? { allergen: m.allergen, times: 0, cleanTimes: 0, firstAt: m.at, lastAt: m.at, lastCleanAt: null, reacted: false, savedWith: [], t: m.t };
      const w = a.savedWith.find((x) => foodKey(x.food) === m.key) ?? { food: m.food, times: 0, cleanTimes: 0, firstAt: m.at };
      // A refused meal is no meal she ate it in: it counts in `times`, never in `savedWith`, which is what puts an allergen in her log for the guide.
      const savedWith = m.refused ? a.savedWith : [...a.savedWith.filter((x) => x !== w), { food: m.food, times: w.times + 1, cleanTimes: w.cleanTimes + (m.clean ? 1 : 0), firstAt: w.firstAt }];
      allergens.set(k, { ...a, times: a.times + 1, cleanTimes: a.cleanTimes + (m.clean ? 1 : 0), lastAt: m.at, lastCleanAt: m.clean ? m.at : a.lastCleanAt, reacted: a.reacted || !!m.reaction, savedWith, t: m.t });
    }
  }
  for (const m of older) {
    const f = foods.get(m.key);
    if (f) {
      f.reacted = true;
      f.allergens = withAllergen(f.allergens, m.allergen);
    }
    const a = allergens.get(m.allergen?.toLowerCase() ?? "");
    if (a) a.reacted = true;
  }

  // The moment a meal settles, as `cleanBefore` asks it of now: its home day is over, and it is CLEAN_AFTER_HOURS old.
  const settles = (m: Read) => Math.max(Date.parse(dayRange(addDays(ymdInZone(new Date(m.t), tz), CLEAN_AFTER_DAYS), tz).from), m.t + CLEAN_AFTER_HOURS * 3_600_000);
  // The meals a reaction also counts against: at or before its time, not settled when it came, and not refused (she did not eat it). With no home day to hold them against, none.
  // Asked of the reaction's own time (`reactionTime`): a sign seen today counts against the meals not settled today.
  const also = (r: Read) => (YMD.test(today) ? counted.filter((m) => m.id !== r.id && !m.refused && m.t <= r.rt && m.t > r.rt - SETTLE_MAX_MS && r.rt < settles(m)).map((m) => ({ food: m.food, allergen: m.allergen })) : []);

  const newestFirst = <T extends { t: number }>(rows: Map<string, T>): Omit<T, "t">[] => [...rows.values()].sort((x, y) => y.t - x.t).map(({ t: _t, ...row }) => row);
  return {
    foods: newestFirst(foods),
    allergens: newestFirst(allergens),
    reactions: [...counted, ...older]
      .filter((m) => m.reaction)
      .sort((a, b) => b.rt - a.rt)
      // Closed only by a clean meal of the same food, later than the reaction. A meal with no
      // food has no key and so no such meal: it stays open.
      .map((m) => ({ entryId: m.id, food: m.food, allergen: m.allergen, reaction: m.reaction, at: m.rtAt, open: !((lastClean.get(m.key) ?? -Infinity) > m.rt), also: also(m) })),
    meals: counted.length,
    complete: opts.complete,
    facts: counted.map((m) => ({ id: m.id, at: m.at, t: m.t, food: m.food, allergen: m.allergen, refused: m.refused, reaction: m.reaction, rt: m.rt, signed: m.signed })),
  };
}

/**
 * The newest reaction on record for a food, or null. "On record" means ever: also one older
 * than the meals read, and also after the food was logged again with no reaction. Ask this,
 * not `foods`, for a food that may be outside the meals read.
 */
export function reactionFor(log: FoodLog, food: string): LoggedReaction | null {
  const key = foodKey(food);
  return (key && log.reactions.find((r) => foodKey(r.food) === key)) || null;
}

/** A reaction is on record after a meal logged with this allergen, ever. */
export function allergenReacted(log: FoodLog, allergen: string | null | undefined): boolean {
  const a = text(allergen).toLowerCase();
  return !isNone(a) && log.reactions.some((r) => r.allergen?.toLowerCase() === a);
}

/** A reaction in one word, for a line or a pill: "Rash", "Vomiting", "Swelling"; "Other" reads "A reaction". */
export function reactionWord(reaction: string): string {
  const word = text(reaction).toLowerCase();
  return isNone(word) || word === "other" ? "A reaction" : word[0].toUpperCase() + word.slice(1);
}

/** "Rash after egg": the reaction and the food it followed, the food in lower case; "a meal" where no food was logged. */
export function reactionAfter(r: { reaction: string; food: string }): string {
  return `${reactionWord(r.reaction)} after ${text(r.food).replace(/\s+/g, " ").toLowerCase() || "a meal"}`;
}

/**
 * The card's reaction line: "Rash after egg, Monday". A reaction on the home's `today` says
 * "today"; one of the six days before says its weekday; an older one its date, so a weekday
 * is never read as this week's.
 */
export function reactionLine(r: { reaction: string; food: string; at: string }, today: string, tz: string): string {
  const line = reactionAfter(r);
  const at = new Date(r.at);
  if (!Number.isFinite(at.getTime()) || !YMD.test(today)) return line;
  const day = ymdInZone(at, tz);
  if (day === today) return `${line}, today`;
  if (day < today && day >= addDays(today, -6)) return `${line}, ${dateWords(at, { weekday: "long", timeZone: tz })}`;
  return `${line}, ${fmtDate(r.at, tz, day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" })}`;
}
