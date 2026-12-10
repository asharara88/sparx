/**
 * The food guide: what her age says of meals, what her log says of allergens, which ideas
 * (lib/food/recipes.ts) are offered or held, a week filled by rules, and the shopping list
 * (Mido, 1 December 2026: "... a personalized nutrition guide and feature to plan including
 * preparation and recipes"). The second of the Meals pull requests; the first holds the facts
 * (lib/food/log.ts) and the plan by hand (lib/food/plan.ts).
 *
 * Everything this file says to a person is health text. Each sentence is listed, word for
 * word, in docs/HEALTH_CLAIMS.md with its source, and lib/food/guide.test.ts fails when one
 * is not. "New health text: none until a paediatrician has read it" (docs/AGES.md): so all of
 * it sits behind one switch on the server, MEAL_IDEAS, off unless it is set (`ideasLevel`),
 * and shown to a home's parents first (`seesIdeas`). It ends at 12 months: a toddler's food
 * needs its own reading.
 *
 * No name and no "she" or "he" in any sentence: the same words serve every child.
 *
 * Pure: relative imports only, so the unit tests load it on its own.
 */
import { SOLIDS_FROM_DAYS } from "../stage.ts";
import { addDays, fmtTime, ymdInZone } from "../time.ts";
import { allergenReacted, foodKey, likeWord, NONE, reactionFor, type FoodLog, type LoggedAllergen, type LoggedFood, type LoggedReaction } from "./log.ts";
import { forms, named, notYet, placesBy, setAside } from "./names.ts";
import { PLAN_DAYS, PLAN_FOOD_MAX, type MealPlan, type PlanDay, type PlanMeal, type Proposal } from "./plan.ts";
import { allergenWords, carriers, holdsWord, IDEA_ALLERGENS, nameKey, namesMain, otherNames, recipeById, RECIPES, type IdeaFrom, type Recipe } from "./recipes.ts";
import { cardNames, FIRST_SHORTS, foodParts, foodsWords, liveWith, newParts, openCheck, samePart, seenLine, signMealId, strictAfterSign, UNDO_SECONDS, type SignRow, type StoredWatch, type Watch, type WatchView } from "./watch.ts";

// ---- the switch ---------------------------------------------------------------------------------

/** Who is shown the guide and the ideas: nobody, a home's parents, or everyone who sees the plan. */
export type IdeasLevel = "off" | "parents" | "all";

/**
 * MEAL_IDEAS as the server holds it. Only the two words turn anything on: unset, empty, "1",
 * "true" or a typing mistake are all off, so the health text is never shown by accident.
 */
export function ideasLevel(raw: string | null | undefined): IdeasLevel {
  const v = (raw ?? "").trim().toLowerCase();
  return v === "parents" || v === "all" ? v : "off";
}

/** A month in days, as lib/stage.ts counts one (so do lib/food/plan.ts and lib/norms.ts). */
const MONTH = 30.4375;

/**
 * The guide's band for an age in days: 6 (from the day solids start, 24 weeks), 7 (7 to 9
 * months), 10 (10 to 12 months). Null before solids, from 12 months, and with no birth date:
 * nothing is said of an age that is not known.
 */
export function guideBand(ageDays: number | null): IdeaFrom | null {
  if (ageDays === null || !Number.isFinite(ageDays) || ageDays < SOLIDS_FROM_DAYS) return null;
  const months = ageDays / MONTH;
  return months >= 12 ? null : months >= 10 ? 10 : months >= 7 ? 7 : 6;
}

/**
 * The "Not yet" reading (lib/food/names.ts `notYet`) runs for this age: under 12 months, also
 * before solids start (a baby of 22 weeks whose meals are logged), and with no birth date,
 * which lib/stage.ts reads as a baby too. Wider than the guide's bands on purpose: honey
 * matters most for the youngest.
 */
export function underOne(ageDays: number | null): boolean {
  return ageDays === null || !Number.isFinite(ageDays) || ageDays / MONTH < 12;
}

/**
 * This viewer reads a planned meal that came from an idea, whatever the child's age: the
 * switch alone says so. A week planned before her first birthday still reads on the day after
 * it, as plain foods, though the guide has ended.
 */
export function readsIdeaRows(level: IdeasLevel, parent: boolean): boolean {
  return level === "all" || (level === "parents" && parent);
}

/** This viewer is shown the guide and the ideas: the switch says so, and the child is in one of the guide's bands. */
export function seesIdeas(level: IdeasLevel, parent: boolean, band: IdeaFrom | null): boolean {
  return band !== null && readsIdeaRows(level, parent);
}

/**
 * FOOD_WATCH as the server holds it: "1" is on, anything else (unset, empty, "true") is off.
 * Its own switch, because carers see it: the one exception to rule 10 of the register
 * (docs/HEALTH_CLAIMS.md, P30 to P34). It stays off until those rows are read.
 */
export function foodWatchOn(raw: string | null | undefined): boolean {
  return (raw ?? "").trim() === "1";
}

/**
 * The new-food watch runs for this child (rule 1 of the watch): its own switch, the guide's
 * switch for anyone (`parents` or `all`: the home's level, not the viewer's, so carers get it
 * too), a child under 12 months by `underOne` (also before 24 weeks and with no birth date; the
 * caller asks it of today or of 4 days ago, so a watch started before the first birthday runs to
 * its end), and a home with the Meal type.
 */
export function watchOn(on: boolean, level: IdeasLevel, young: boolean, hasMealType: boolean): boolean {
  return on && level !== "off" && young && hasMealType;
}

// ---- what the guide says ------------------------------------------------------------------------

/** The band's own lines: its name, how many meals, what texture. */
export const GUIDE: Record<IdeaFrom, { age: string; lines: string[] }> = {
  6: { age: "Around 6 months", lines: ["One meal a day to start, a few spoons at a time.", "Smooth or mashed food, and soft finger foods.", "Vegetables that are not sweet come first: broccoli, cauliflower, spinach."] },
  7: { age: "7 to 9 months", lines: ["Moving towards three meals a day.", "Mashed food with soft lumps, and finger foods."] },
  10: { age: "10 to 12 months", lines: ["Three meals a day.", "Chopped food and soft chunks, and more finger foods."] },
};

/** Said in every band. */
export const GUIDE_ALWAYS = ["No salt or sugar in the food or in the cooking water.", "Breast milk or formula stays the main drink until 12 months."];

/** An idea's page: how it is served at this age, and the line under every idea. */
export const TEXTURE: Record<IdeaFrom, string> = {
  6: "At this age: smooth or mashed.",
  7: "At this age: mashed, with soft lumps.",
  10: "At this age: chopped, in small soft pieces.",
};
export const SERVE_WARM = "Serve lukewarm.";
/** Under every idea, whatever it is. */
export const STAY = "Stay with the baby for the whole meal.";

/** How an allergen goes in, and when to ask first. */
export const ALLERGEN_HOW = "One new one at a time, a small taste, on a day with no illness. Once one is in with no reaction, keep offering it.";
export const ALLERGEN_ASK = "With eczema or a known food allergy, ask the doctor before a new one.";
/** In their place while new allergens are held (`holdsNew`). */
export const ALLERGEN_HELD = "Ask the doctor before a new allergen: a reaction or an allergy is on record.";
/** In its place while a reaction on record cannot be placed (`unplaced`): nothing with an allergen is proposed, offered or saved in one tap. A meal already on the plan stays there (`ruledOut`), so the line does not say "planned". */
export const ALLERGEN_UNPLACED = "A reaction is on record after a meal that may have held an allergen. Nothing with an allergen is offered: ask the doctor first.";
/** An allergen idea's page, while the allergen is not in her log. */
export const ALLERGEN_FIRST = "The first time: a small taste, early in the day, and no other new food that day.";
/** An idea's page, in place of "Plan it", when the idea is held (`held`). */
export const IDEA_HELD = "Not offered: a reaction or an allergy is on record. Ask the doctor first.";
/** In "Plan it", while a day is too close to another first taste for this one (`gapDays`). */
export const IDEA_GAP = "A day within three days of another first taste of an allergen is not offered.";
/** On an idea that would bring a first allergen with another food that is not in her log (`carrierLogged`). */
export const IDEA_WAITS = "The other food in it is not in the log yet. Offer that one on its own first, so that only one thing is new.";
/** The Allergens card: what her log says of each, as facts. Each is followed by the allergens' names. */
export const ALLERGEN_LINES = {
  reacted: "A reaction on record:",
  kept: "Logged, no reaction on record:",
  fresh: "Logged, too soon to say:",
  notYet: "Not logged yet:",
} as const;

/** The closed list on the guide: what waits, and what is made safe first. */
export const NOT_YET = [
  "Honey: not before 12 months.",
  "Whole or chopped nuts: not before 5 years. Smooth nut butter stirred into food is fine.",
  "Salt, sugar, stock cubes and gravy.",
  "Cows' milk as a drink: not before 12 months. In cooking or mixed with food it is fine.",
  "Runny eggs: cook until the white and the yolk are firm.",
  "Grapes, cherry tomatoes and other small round foods: cut lengthways into quarters.",
  "Hard raw foods like carrot or apple: cook until soft.",
  "Shark, swordfish and marlin.",
  "Mould-ripened and unpasteurised cheese.",
  "Rice drinks.",
];

/** Said on the guide and on every idea's page until a paediatrician has read them (docs/HEALTH_CLAIMS.md: no row is read yet). */
export const GUIDE_READER = "Not yet read by a paediatrician.";
/** The guide's last line: where it comes from, who has not read it, and what it does not know. Its credit is four words, so that the page keeps to its 150 (docs/DESIGN.md). */
export const GUIDE_SOURCE = `NHS first foods guidance. ${GUIDE_READER} The doctor knows this child.`;

// ---- the new-food watch's sentences (P30 to P34) --------------------------------------------------

/** P32: above everything on the watch's sheet; the line itself calls the ambulance. */
export const WATCH_AMBULANCE = "Lips or tongue suddenly swollen, struggling to breathe, limp or floppy: call an ambulance.";
/** P31: the two headings, and the signs under each. */
export const WATCH_FIRST_HEADING = "In the first 2 hours";
export const WATCH_LATER_HEADING = "Later, and over the next days";
export const WATCH_SIGNS: { first: SignRow[]; later: SignRow[]; other: SignRow } = {
  first: [
    { id: "w1", text: "Hives or a red, itchy rash.", short: "rash", value: "Rash" },
    { id: "w2", text: "Swollen face or eyes.", short: "swollen face", value: "Swelling" },
    { id: "w3", text: "Being sick.", short: "being sick", value: "Vomiting" },
  ],
  later: [
    { id: "w4", text: "Being sick again and again, or reflux worse.", short: "being sick again", value: "Vomiting" },
    { id: "w5", text: "Loose stool, much more often than usual.", short: "loose stool", value: "Other" },
    { id: "w6", text: "Eczema much worse than usual, or new red, itchy skin.", short: "eczema", value: "Rash" },
  ],
  other: { id: "other", text: "Another sign", short: "another sign", value: "Other" },
};
/** P34: two new foods at once. */
export const WATCH_TWO_FOODS = "Two foods at once: if there is a reaction, you will not know which.";
/** P33: after a sign. */
export const WATCH_STOP = "Stop that food and ask the doctor.";
export const WATCH_AGAIN = "Being sick again and again: call the doctor now.";
export const WATCH_STRICT = "Soon after the food, or two signs together: call the doctor now, or an ambulance for any sign at the top.";
/** P30: said once, in the sheet's ready state. */
export const WATCH_NOT_TEST = "It is not an allergy test.";
/** P33: the plan's line for 3 days after a reaction seen in a watch. */
export const WATCH_REACTION_LOGGED = "Reaction logged: ask the doctor.";
/** P34: after the plan's next new food's day. */
export const WATCH_ONE_AT_A_TIME = "One new food at a time.";

/** Every sentence of the watch, for the test that holds them to docs/HEALTH_CLAIMS.md. */
export function watchLines(): string[] {
  return [WATCH_AMBULANCE, WATCH_FIRST_HEADING, WATCH_LATER_HEADING, ...WATCH_SIGNS.first.map((r) => r.text), ...WATCH_SIGNS.later.map((r) => r.text), WATCH_SIGNS.other.text, WATCH_TWO_FOODS, WATCH_STOP, WATCH_AGAIN, WATCH_STRICT, WATCH_NOT_TEST, WATCH_REACTION_LOGGED, WATCH_ONE_AT_A_TIME];
}

const capFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * The watch's sheet, every line in its order (the spec's section 3), for one watch: what the
 * client draws, and the only place its words are made. `others`: every watch of the child, this
 * one among them. `memberId`: whose sign Undo may take back.
 */
export function watchSheet(w: Watch, opts: { canAdd: boolean; canMark: boolean; now: number; tz: string; today: string; others: Watch[]; stored: StoredWatch; emergencyTel: string | null; cardWords: string[]; memberId: string | null }): WatchView {
  const { now, tz } = opts;
  const foods = foodsWords(w.foods);
  const ready = w.state === "ready";
  const live = (o: Watch) => o.open && (o.state === "running" || o.state === "ready" || o.state === "seen");
  const other = opts.others.filter((o) => o.id !== w.id && live(o) && o.state !== "seen").sort((a, b) => Date.parse(b.t0) - Date.parse(a.t0))[0] ?? null;
  // W7: two parts new at the meal, or this new food overlaps another watch of a new food.
  const twoFoods = w.twoNew || (w.holdsNew && opts.others.some((o) => o.id !== w.id && o.holdsNew && Date.parse(o.t0) < Date.parse(w.wEnd) && Date.parse(o.wEnd) > Date.parse(w.t0)));
  let foot: WatchView["foot"] = { kind: "none" };
  // Rule 36: a food the health card's Allergies line names never ends "watched 3 days".
  if (ready && cardNames(w, opts.cardWords)) foot = { kind: "words", words: "Checks done." };
  else if (ready) foot = { kind: "ready", words: `${capFirst(foods)}: watched 3 days, nothing logged`, note: WATCH_NOT_TEST, mark: opts.canMark };
  else if (opts.canAdd && w.open && w.state === "running") {
    if (openCheck(w, now)) foot = { kind: "tick" };
    else {
      const next = w.checks.filter((c) => !c.covered && Date.parse(c.opensAt) > now).sort((a, b) => Date.parse(a.opensAt) - Date.parse(b.opensAt))[0];
      if (next) {
        const day = ymdInZone(new Date(next.opensAt), tz);
        foot = { kind: "words", words: `Next check: ${day === opts.today ? "" : day === addDays(opts.today, 1) ? "tomorrow " : `${day} `}${fmtTime(next.opensAt, tz)}` };
      } else if (w.checks.every((c) => c.covered)) foot = { kind: "words", words: "Checks done." };
    }
  }
  const mine = opts.memberId
    ? Object.values(opts.stored.active).flatMap((a) => a.signs).filter((x) => x.by === opts.memberId).sort((a, b) => Date.parse(b.saved) - Date.parse(a.saved))[0]
    : undefined;
  const t0 = Date.parse(w.t0);
  const wEnd = Date.parse(w.wEnd);
  const signsIn = Object.values(opts.stored.active).flatMap((a) => a.signs).filter((x) => Date.parse(x.at) >= t0 && Date.parse(x.at) < wEnd);
  // The stricter line is read against every watch the sign fell in, not only this one: a rash 1 hour
  // after egg, saved while zucchini from yesterday is watched too, is a sign of egg's first 2 hours.
  const seenAt = w.seen ? Date.parse(w.seen.at) : null;
  const strict = seenAt !== null && opts.others.some((o) => (o.id === w.id || (seenAt >= Date.parse(o.t0) && seenAt < Date.parse(o.wEnd))) && strictAfterSign(o, opts.stored));
  return {
    id: w.id,
    tz,
    subjectId: w.subjectId,
    signMealId: signMealId(opts.others) ?? w.id,
    keys: w.foods,
    t0,
    wEnd,
    t0s: [...new Set([t0, ...liveWith(w, opts.others).map((o) => Date.parse(o.t0))])],
    title: `Watching ${foods}`,
    dayLine: w.day ? `Day ${w.day} of 3` : "Day 3 is over",
    foodsLine: liveWith(w, opts.others).length > 1 ? `while watching ${foodsWords(liveWith(w, opts.others).flatMap((o) => o.foods))}` : `after ${foods}`,
    ambulance: WATCH_AMBULANCE,
    tel: opts.emergencyTel,
    twoFoods: twoFoods ? WATCH_TWO_FOODS : null,
    signs: opts.canAdd && w.open && w.state !== "watched" && w.state !== "lapsed" ? { firstHeading: WATCH_FIRST_HEADING, first: WATCH_SIGNS.first, laterHeading: WATCH_LATER_HEADING, later: WATCH_SIGNS.later, other: WATCH_SIGNS.other } : null,
    missed: w.checks.some((c) => c.missed) ? "A check was missed." : null,
    also: other ? { words: `Also watching ${foodsWords(other.foods)}`, id: other.id } : null,
    lastTick: w.lastTick && w.state !== "seen" ? `Last check: ${fmtTime(w.lastTick, tz)}, nothing seen.` : null,
    reader: GUIDE_READER,
    foot,
    after: { stop: WATCH_STOP, strict: WATCH_STRICT, again: WATCH_AGAIN, anything: "Anything else?", againShort: WATCH_SIGNS.later[0].short, firstShorts: [...FIRST_SHORTS] },
    seen: w.seen ? { line: seenLine(w, opts.others, opts.today, tz), strict: strict || strictAfterSign(w, opts.stored), again: signsIn.some((x) => x.short === WATCH_SIGNS.later[0].short) } : null,
    undo: mine && now - Date.parse(mine.saved) < UNDO_SECONDS * 1000 ? { saved: Date.parse(mine.saved) } : null,
    may: { add: opts.canAdd, mark: opts.canMark && !cardNames(w, opts.cardWords) },
  };
}
/** Every sentence above, for the test that holds them to docs/HEALTH_CLAIMS.md. */
export function guideSentences(): string[] {
  return [...Object.values(GUIDE).flatMap((g) => [g.age, ...g.lines]), ...GUIDE_ALWAYS, ...Object.values(TEXTURE), SERVE_WARM, STAY, ALLERGEN_HOW, ALLERGEN_ASK, ALLERGEN_HELD, ALLERGEN_UNPLACED, ALLERGEN_FIRST, IDEA_HELD, IDEA_GAP, IDEA_WAITS, ...Object.values(ALLERGEN_LINES), ...NOT_YET, GUIDE_READER, GUIDE_SOURCE];
}

// ---- her log and the allergens ------------------------------------------------------------------

/** A reaction's meals: the one it was saved on, and those that had not settled when it came (lib/food/log.ts `also`). It counts against each. */
const reactionMeals = (log: FoodLog) => log.reactions.flatMap((r) => [{ food: r.food, allergen: r.allergen }, ...r.also]);

/** The foods an allergen was saved with that count for it: those whose name does not set it aside (lib/food/names.ts `setAside`: "Egg yolk", "Oat milk"). */
const counting = (a: LoggedAllergen) => a.savedWith.filter((w) => !setAside(w.food, a.allergen));
/** Tried: a clean meal with it (lib/food/log.ts `cleanMeal`) counts. Only what a parent picked, and never under a name that sets it aside. */
const tried = (a: LoggedAllergen) => counting(a).some((w) => w.cleanTimes > 0);

/** In her log: a meal was saved with this allergen whose food's name does not set it aside. */
export function allergenIn(log: FoodLog, allergen: string | null | undefined): boolean {
  const k = (allergen ?? "").toLowerCase();
  return log.allergens.some((a) => a.allergen.toLowerCase() === k && counting(a).length > 0);
}

/**
 * The Meal entry's "Allergen in it" answers against her log, each in the entry's order and
 * spelling. Each line is a fact of her log, so an allergen a reaction only points at (by the
 * food's name, or by what the same food was logged with on another day: `reactedAllergens`)
 * is in no line: the card does not say it has a reaction, and does not say it has none.
 */
export type AllergenStatus = {
  /** Logged, a meal with it is clean (lib/food/log.ts `cleanMeal`) under a name that does not set it aside (`tried`), and no reaction is on record after it. Empty while a reaction cannot be placed (`unplaced`). */
  kept: string[];
  /** Logged with no reaction on record, and no meal counts yet: eaten today or late yesterday, or only as a food whose name sets it aside ("Egg yolk"). */
  fresh: string[];
  /** A reaction is on record after a meal logged with it, ever: saved on that meal, or on a later one before that meal had settled. */
  reacted: string[];
  /** Not in her log. Empty for a child past the cap, whose older meals were not read. */
  notYet: string[];
};

export function allergenStatus(log: FoodLog, options: string[]): AllergenStatus {
  const logged = new Map(log.allergens.map((a) => [a.allergen.toLowerCase(), a]));
  const status: AllergenStatus = { kept: [], fresh: [], reacted: [], notYet: [] };
  const pointed = reactedAllergens(log, options);
  const unsettled = new Set(log.reactions.flatMap((r) => r.also.map((m) => (m.allergen ?? "").toLowerCase())));
  // While a reaction cannot be placed (`unplaced`) no allergen is said to have none: it goes in no line.
  const open = unplaced(log);
  const seen = new Set<string>();
  for (const raw of options) {
    const o = typeof raw === "string" ? raw.trim() : "";
    const k = o.toLowerCase();
    if (!o || k === NONE.toLowerCase() || seen.has(k)) continue;
    seen.add(k);
    if (allergenReacted(log, o) || unsettled.has(k)) status.reacted.push(o);
    else if (pointed.has(k)) continue;
    else if (logged.has(k)) {
      if (!tried(logged.get(k)!)) status.fresh.push(o);
      else if (!open) status.kept.push(o);
    }
    else if (log.complete) status.notYet.push(o);
  }
  return status;
}

/** What a family types on the card to say there is none (the Emergency card asks until something is typed). */
const NO_ALLERGY = /^(no|none|nil|na|n a|nothing|unknown|not known|none known|no known|none so far|none yet|(no|no known|no food|no known food) allerg(y|ies)|nka|nkda|nkfa|لا|لا يوجد|لا شيء|нет|нет аллергии)$/u;

/**
 * The child's card names an allergy (`card`: profile.allergies, the family's own words). Words
 * that say there is none ("None", "None known", "N/A") name none; any other words do, since a
 * line that cannot be read is treated as an allergy.
 */
export function namesAllergy(card: unknown): boolean {
  if (typeof card !== "string") return false;
  const words = card.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return words.length > 0 && !NO_ALLERGY.test(words);
}

/**
 * No new allergen is offered while this holds: a reaction is on record, after any food, or
 * the child's card names an allergy (`namesAllergy`). It lifts by itself only when neither is
 * true; nothing here decides a reaction is over.
 */
export function holdsNew(log: FoodLog, cardAllergies: unknown): boolean {
  return log.reactions.length > 0 || namesAllergy(cardAllergies);
}

/** Words of a food's name that say how it is made or joined, not what it is. */
const FILLER = new Set(["and", "with", "the", "mash", "mashed", "puree", "pureed", "plain", "soft", "chopped", "fingers", "stewed", "boiled", "hard", "cooked", "steamed", "baked"]);
/**
 * An amount, not a food: a word with a number in it ("100g", "2x", "50ml") or a measure written
 * out ("grams", "tsp", "cups"). Shared amounts never tie two foods together ("Carrot 100g" and
 * "Banana 100g").
 */
const MEASURES = new Set(["gram", "grams", "tsp", "tbsp", "cup", "cups", "spoon", "spoons", "ounce", "ounces", "غرام", "جرام", "ملعقة", "كوب"]);
const amount = (w: string) => /\p{N}/u.test(w) || MEASURES.has(w);
const nameWords = (name: string | null | undefined) => nameKey(name).split(" ").filter((w) => w.length >= 3 && !FILLER.has(w) && !amount(w));
/**
 * Words too short for `nameWords` that may still be a food ("PB", "OJ"): one or two letters,
 * read only for the hold, and only whole (`nearReaction`). A joining word, a measure or a time
 * of day is not a food (English and Arabic: "w" as in "w/", "g", "ml", "pm"; "مع", "في"), and
 * neither is a word with a number in it ("2", "x2", "2x"): none of these holds anything.
 */
const JOINS = new Set([
  "a", "an", "s", "on", "in", "of", "or", "no", "to", "at", "by", "n", "w", "x", "am", "pm",
  "g", "gr", "kg", "mg", "ml", "cl", "dl", "l", "oz", "lb", "tb", "ts", "pc",
  "و", "ب", "ل", "ع", "مع", "في", "من", "او", "مش", "غ", "مل", "كغ",
]);
const shortWords = (name: string | null | undefined) => nameKey(name).split(" ").filter((w) => w.length > 0 && w.length < 3 && !/\p{N}/u.test(w) && !JOINS.has(w));
/** One food typed two ways: "egg" and "eggs", "strawberry" and "strawberries". Wide on purpose ("pea" and "pear"). */
const sameWord = (a: string, b: string) => {
  const n = Math.max(3, Math.min(a.length, b.length) - 1);
  return a.slice(0, n) === b.slice(0, n);
};

/** The same word, give or take its ending: "eggs" and "eggy" tell "egg"; "eggplant" and "veggie" do not. */
const tells = (word: string, of: string) => word.startsWith(of) && word.length - of.length <= 2;
// `likeWord` (one whole word, give or take its ending; not "pea" and "pear", which `sameWord` joins) lives in lib/food/log.ts, shared with the new-food watch.

/** Words that say a food is left out: "without egg", "no egg". "Egg-free" is read by the word after. */
const LEFT_OUT = new Set(["without", "no", "non"]);
/** The words of a food's name that can tell an allergen: its words, less one the name says is left out. */
const tellingWords = (food: string) => {
  const all = nameKey(food).split(" ");
  return all.filter((w, i) => w.length >= 3 && !FILLER.has(w) && !amount(w) && all[i + 1] !== "free" && !LEFT_OUT.has(all[i - 1] ?? ""));
};

/**
 * The allergens a reaction on record points at, in lower case. A reaction counts against the
 * meal it was saved on and against every meal that had not settled when it came (`reactionMeals`:
 * first egg at 08:00 and a rash logged at 10:30, alone or on "Banana", points at egg). Three
 * ways, the first a fact of her log and the other two a reading of it:
 *   - the meal the reaction followed was logged with it;
 *   - the same food was logged with it on another day ("French toast" with Egg last week, and
 *     today left at "None", which is where the Meal entry starts, with a rash);
 *   - the food's own name tells it: a word of the name is the allergen's own name, or one the
 *     ideas know it by (lib/food/recipes.ts `allergenWords`), give or take its ending. An
 *     omelette logged with "None" is still egg, and "Porridge with milk" is milk; "Egg-free
 *     pasta" and "Pasta without egg" are not egg. So is a word of the wider list
 *     (lib/food/names.ts `named`): "Cheese" and "Labneh" are milk, "Salmon" fish, "Hummus" sesame.
 * It reads too much rather than too little ("Coconut yoghurt" points at milk), and only knows
 * its words: a reaction after a food it cannot read holds every allergen (`unplaced`). Everything below that
 * decides what is offered, proposed or saved in one tap asks this; the guide's card, which
 * states facts, asks only the first (`allergenStatus`). `options`: allergens to read beside
 * the ideas' and the ones in her log (the Meal entry's answers, for the card).
 */
export function reactedAllergens(log: FoodLog, options: string[] = []): Set<string> {
  const meals = reactionMeals(log);
  const after = new Set(meals.map((m) => foodKey(m.food)));
  const out = new Set<string>(log.allergens.filter((a) => a.reacted).map((a) => a.allergen.toLowerCase()));
  for (const m of meals) for (const a of [m.allergen ?? "", ...named(m.food)]) if (a) out.add(a.toLowerCase());
  for (const f of log.foods) if (f.reacted || after.has(f.key)) for (const a of f.allergens) out.add(a.toLowerCase());
  const answers = [...IDEA_ALLERGENS, ...log.allergens.map((a) => a.allergen), ...options].map((a) => (typeof a === "string" ? a.trim().toLowerCase() : ""));
  const candidates = [...new Set(answers)].filter((a) => a && a !== NONE.toLowerCase() && !out.has(a));
  for (const m of meals) {
    const words = tellingWords(m.food);
    for (const a of candidates) if ([...allergenWords(a), ...nameWords(a)].some((x) => words.some((w) => tells(w, x)))) out.add(a);
  }
  return out;
}

/** The plain foods the ideas know, by the words of their main foods ("sweet potato" is two, and "sweet" alone is no food). */
const FOODS = new Set(RECIPES.flatMap((r) => r.main.flatMap((w) => w.split(" "))).filter((w) => w !== "sweet"));
/** Words that say how a food is made, served or joined, and nothing of what it is. */
const HOW = new Set([...FILLER, "sweet", "scrambled", "fried", "poached", "roasted", "grilled", "toasted", "grated", "sliced", "slices", "pieces", "sticks", "ripe", "fresh", "warm", "cold", "small", "little", "some", "first", "taste", "cow", "cows", "on", "in", "of", "a", "an", "or", "s"]);
const oneOf = (w: string, set: Set<string>) => forms(w).some((f) => set.has(f));

/**
 * A name that does not tell what was in the meal. Every word is read, a short one too ("PB
 * toast": the toast does not place what "PB" may be), less a bare number. It tells nothing
 * when no word is a plain food the ideas know or a word that names an allergen
 * (lib/food/names.ts `placesBy`): no food at all, "First taste", "Sweets". It does not tell
 * all when a word is none of those and no word of how a food is made ("Toast with jam", "Red
 * pepper", a dish such as "Pancake"), or when it is fingers or sticks of fish or chicken: the
 * crumb may hold wheat, egg and milk.
 */
function tellsNot(food: string): boolean {
  const all = nameKey(food).split(" ").filter((w) => w && !/^\d+$/.test(w));
  const known = (w: string) => placesBy(w) || oneOf(w, FOODS);
  if (!all.some(known)) return true;
  if (all.some((w, i) => i > 0 && ["fingers", "finger", "sticks", "stick"].includes(w) && (all[i - 1] === "chicken" || named(all[i - 1]).includes("fish")))) return true;
  return all.some((w) => !known(w) && !oneOf(w, HOW));
}

/**
 * A reaction on record that cannot be placed: it was saved with no allergen picked, and one of
 * its meals (`reactionMeals`: its own, and those that had not settled) was saved with no
 * allergen, is no idea by its title, and has a name that does not tell what was in it
 * (`tellsNot`): a rash logged alone, or after "Red pepper", "Toast with jam", "PB toast",
 * "Pancake" or "Fish fingers". It may have been to anything in that meal, so while it is on
 * record nothing with an allergen is proposed, offered or saved in one tap (`held`, `heldBack`,
 * `fillWeek`). For good, as every hold here: a later clean meal does not lift it. A reaction
 * saved on a meal with its allergen picked is placed by that pick, whatever else was eaten that
 * day; the earlier meals still count for what it holds (`reactedAllergens`, `nearReaction`).
 */
export function unplaced(log: FoodLog): boolean {
  return log.reactions.some((r) => !r.allergen && [r, ...r.also].some((m) => !m.allergen && !RECIPES.some((i) => nameKey(i.title) === nameKey(m.food)) && tellsNot(m.food)));
}

/**
 * A food whose name is near something a reaction is on record after: it shares a word with
 * the food the reaction followed ("Eggs" for "Scrambled egg", "Crepe" for "Crêpe"), with
 * another name the ideas know for that food ("Courgette" after "Zucchini"), or with an
 * allergen the reaction points at ("Egg" for "Egg yolk"), or it holds a word the ideas know
 * that allergen by ("Yoghurt" after a reaction to a meal logged with Milk), or its name may
 * hold that allergen by the wider list (lib/food/names.ts `named`: "Labneh" and "Cheese on
 * toast" after milk, whatever they were saved with), or it shares a whole short word with the
 * food the reaction followed ("PB" after "PB toast", "PB sandwich" after "PB"). The log counts a
 * food typed another way as another food; a proposal must not. It holds too much rather than
 * too little: "Pear" after "Peas".
 */
export function nearReaction(name: string, log: FoodLog): boolean {
  const reacted = [...reactedAllergens(log)];
  const record = [...reactionMeals(log).flatMap((m) => [...nameWords(m.food), ...otherNames(m.food)]), ...reacted.flatMap((a) => nameWords(a))];
  const key = nameKey(name);
  const short = new Set(reactionMeals(log).flatMap((m) => shortWords(m.food)));
  return nameWords(name).some((w) => record.some((x) => sameWord(w, x))) || shortWords(name).some((w) => short.has(w)) || reacted.some((a) => allergenWords(a).some((w) => key.includes(w))) || named(name).some((a) => reacted.includes(a));
}

/**
 * An idea a reaction on record points at: at its allergen (`reactedAllergens`: an omelette
 * logged with "None" points at every egg idea), or at a food whose name holds one of its main
 * ingredients, however it was spaced ("eggs" for every idea made of egg, and "Sweet-potato" for
 * the sweet potato ideas; so would "eggplant": holding one idea too many is the safe mistake).
 */
function ideaReacted(recipe: Recipe, log: FoodLog): boolean {
  if (recipe.allergen && reactedAllergens(log).has(recipe.allergen.toLowerCase())) return true;
  const title = nameKey(recipe.title);
  return reactionMeals(log).some((m) => {
    const food = nameKey(m.food);
    return !!food && (food === title || recipe.main.some((word) => namesMain(m.food, word)));
  });
}

/**
 * An idea that is not offered, and whose Log it never saves in one tap (lib/food/plan.ts
 * `prefill`, `hold`): a reaction on record points at its meal (`pointsAt`, which holds
 * `ideaReacted`, a like name and what her log holds for its title: an idea that is offered is
 * never one whose own row would then say a reaction is on record); or it carries an
 * allergen that is not in her log while new allergens are held (`hold`, from `holdsNew`); or it
 * carries any allergen while a reaction on record cannot be placed (`unplaced`): its own, one
 * her log holds for its title, or one its name may hold.
 */
export function held(recipe: Recipe, log: FoodLog, hold: boolean): boolean {
  const meal = mealOfRecipe(recipe);
  // While a reaction cannot be placed, every allergen the idea may carry counts, as in `heldBack`: its own, what her log holds for its title, and what its name may hold.
  if (unplaced(log) && carried(meal, log).length > 0) return true;
  return pointsAt(meal, log) || (!!recipe.allergen && hold && !allergenIn(log, recipe.allergen));
}

/**
 * An idea that would bring an allergen her log does not hold comes with a food she already
 * eats: every other food it is made with (lib/food/recipes.ts `carriers`) is in her log, with
 * no reaction on record after it. True for an idea with no allergen, one whose allergen is
 * already in her log, and one that is the allergen alone. Where it is false the idea is not
 * proposed, not offered as a chip and not planned from its page: two things would be new.
 */
export function carrierLogged(recipe: Recipe, log: FoodLog): boolean {
  if (!recipe.allergen || allergenIn(log, recipe.allergen)) return true;
  return carriers(recipe).every((w) => log.foods.some((f) => !f.reacted && holdsWord(f.key, w)));
}

/** The idea a meal is: by its id, or by its name. */
const ideaOf = (meal: PlanMeal) => recipeById(meal.recipe) ?? RECIPES.find((r) => nameKey(r.title) === nameKey(meal.food)) ?? null;
/** Every allergen a meal carries or may hold, in lower case: the row's own, its idea's, all her log holds for this food, and what its name may hold (lib/food/names.ts `named`). */
function carried(meal: PlanMeal, log: FoodLog): string[] {
  const known = log.foods.find((f) => f.key === foodKey(meal.food));
  return [meal.allergen, ideaOf(meal)?.allergen, known?.allergen, ...(known?.allergens ?? []), ...named(meal.food)].map((a) => (a ?? "").toLowerCase()).filter(Boolean);
}

/**
 * A meal a reaction on record rules out, as a fact of her log: what its row's mark and the list
 * to buy follow (`reactionOn`, `buyList`). A reaction is on record after this very food
 * (`reactionFor`: "PB" after a rash on "PB", though the name has no word the app reads), or it
 * is one of the meals a reaction counts against (`reactionMeals`: "PB" eaten at 08:00, the rash
 * saved on banana at 10:30); or an
 * allergen it carries or names has one (`reactedAllergens`: named by the wider list, or by a
 * word of its own give or take the ending, "Eggy bread"; not one the name sets aside, "Oat
 * milk"); or it is the food of an idea a
 * reaction points at (`ideaReacted`, by its id or by its name: "Chicken with soft vegetables,
 * chopped" after a rash that followed courgette); or its name shares a whole word, give or take
 * its ending (`likeWord`), with the food a reaction followed or with another name the ideas know
 * for that food: "Carrots", "Apple sauce" and "Chicken soup" after carrot, apple and chicken,
 * "Courgette" after "Zucchini" (not by a word the name says is left out: "Egg-free pasta" after
 * "Scrambled egg"). Narrower than the hold (`pointsAt`): "Pear" after a rash on
 * "Peanut butter" and "Coriander" after "Corn" are held and wear no mark, since no reaction is
 * on record after them.
 */
export function ruledOut(meal: PlanMeal, log: FoodLog): boolean {
  if (log.reactions.length === 0) return false;
  if (reactionFor(log, meal.food)) return true;
  // One of the meals a reaction counts against (its own, and those not settled when it came) was this very food, whatever its name ("PB" at 08:00, a rash on banana at 10:30).
  const very = foodKey(meal.food);
  if (very && reactionMeals(log).some((m) => foodKey(m.food) === very)) return true;
  const reacted = reactedAllergens(log);
  const idea = ideaOf(meal);
  // Named too by a word of its own, give or take the ending ("Eggy bread", "Milky rice"), unless the name sets the allergen aside ("Oat milk").
  const says = tellingWords(meal.food);
  const names = (a: string) => !setAside(meal.food, a) && [...allergenWords(a), ...nameWords(a)].some((x) => says.some((w) => tells(w, x)));
  if (carried(meal, log).some((a) => reacted.has(a)) || [...reacted].some(names) || (!!idea && ideaReacted(idea, log))) return true;
  const record = reactionMeals(log).flatMap((m) => [...nameWords(m.food), ...otherNames(m.food)]);
  // A word the name says is left out, of an allergen a reaction points at, is no shared word: "Egg-free pasta" after "Scrambled egg", "Oat milk" after "Porridge with milk".
  const aside = (w: string) => [...reacted].some((a) => setAside(meal.food, a) && [...allergenWords(a), ...nameWords(a)].some((x) => tells(w, x)));
  return says.filter((w) => !aside(w)).some((w) => record.some((x) => likeWord(w, x)));
}

/**
 * A meal a reaction on record points at, whether it was planned from an idea or typed: one it
 * rules out (`ruledOut`), or one whose food is near it by the wide reading (`nearReaction`:
 * "Pear" after "Peas"). The hold: such a meal is not offered as a chip or as an idea (`noChip`,
 * `held`), "Fill the week" does not propose it and Log it does not save it in one tap
 * (`heldBack`). Only the narrower `ruledOut` puts the reaction on its row and takes it off the
 * list to buy. A meal that is only held (a first taste while new allergens are held, or any
 * meal with an allergen while a reaction cannot be placed: `held`, `heldBack`) is not pointed
 * at: it loses its one tap and its chip, and keeps its row as it was and its place on the list.
 */
export function pointsAt(meal: PlanMeal, log: FoodLog): boolean {
  return log.reactions.length > 0 && (ruledOut(meal, log) || nearReaction(meal.food, log));
}

/**
 * The reaction a planned meal's row wears ("Rash on record", where "New" would stand): the
 * newest on record for this very food, else the newest that rules the meal out by itself
 * (`ruledOut`, asked of each reaction alone), else, where only several together do, the newest
 * of all. Null for a meal no reaction rules out.
 */
export function reactionOn(meal: PlanMeal, log: FoodLog): LoggedReaction | null {
  const own = reactionFor(log, meal.food);
  if (own || !ruledOut(meal, log)) return own;
  const clear = { allergens: log.allergens.map((a) => ({ ...a, reacted: false })), foods: log.foods.map((f) => ({ ...f, reacted: false })) };
  return log.reactions.find((r) => ruledOut(meal, { ...log, ...clear, reactions: [r] })) ?? log.reactions[0] ?? null;
}

/**
 * A meal whose Log it does not save in one tap while the switch is on: one a reaction on record
 * points at (`pointsAt`); or one that carries or names any allergen while a reaction cannot be
 * placed (`unplaced`); or, for a baby under 12 months (`baby`: `underOne`), a food the guide's
 * own "Not yet" list rules out (lib/food/names.ts `notYet`: honey, whole nuts, cows' milk as a
 * drink).
 */
export function heldBack(meal: PlanMeal, log: FoodLog, baby: boolean): boolean {
  return pointsAt(meal, log) || (log.reactions.length > 0 && carried(meal, log).length > 0 && unplaced(log)) || (baby && notYet(meal.food));
}

/** A food whose name may hold an allergen that is not in her log (lib/food/names.ts `named`): a first taste by its name, whatever it was saved with. */
export function firstByName(food: string, log: FoodLog): boolean {
  return named(food).some((a) => !allergenIn(log, a));
}

/**
 * A food of hers the day's sheet offers no chip of while the switch is on: one whose Log it is
 * not one tap (`heldBack`: a reaction on record points at it, it carries or names an allergen
 * while a reaction cannot be placed, or, under 12 months, the "Not yet" list rules it out); and,
 * under 12 months (`baby`), one that is a first taste by its name (`firstByName`: "Peanut butter
 * toast" saved with "None"), since a tap on a chip plans it on any day and the three days
 * between first tastes could not hold. It can still be typed. The three days are a rule of the
 * guide, which ends at 12 months: a toddler whose "Toast" was always saved with "None" keeps its chip.
 */
export function noChip(food: string, log: FoodLog, baby: boolean): boolean {
  return heldBack({ food }, log, baby) || (baby && firstByName(food, log));
}

/** The meal the plan stores for an idea: its title, its id and its allergen. */
export function mealOfRecipe(recipe: Recipe): PlanMeal {
  return { food: recipe.title, recipe: recipe.id, ...(recipe.allergen ? { allergen: recipe.allergen } : {}) };
}

// ---- a week filled by rules ---------------------------------------------------------------------

/** A new allergen is proposed no sooner than this many days after the last new one (ours: P19). */
export const NEW_ALLERGEN_GAP_DAYS = 3;
/** And only once this many foods are in her log (ours: P19; vegetables come first, P2). */
export const FOODS_BEFORE_ALLERGENS = 3;


const dayNo = (ymd: string) => Math.round(Date.parse(`${ymd}T00:00:00Z`) / 86_400_000);

/**
 * When an allergen was first tasted, as her log holds it: its first meal, and its first meal
 * that counts (`counting`). After "Egg yolk" saved with Egg three weeks ago, the first
 * "Scrambled egg" is a first taste too, on its own day.
 */
const firstTastes = (a: LoggedAllergen): string[] => [a.firstAt, ...counting(a).map((w) => w.firstAt).sort((x, y) => Date.parse(x) - Date.parse(y)).slice(0, 1)];

/**
 * The days of first tastes in her log, as day numbers: each allergen's (`firstTastes`), and the
 * first and the newest meal of every food whose name may hold an allergen that is not in
 * (`firstByName`: "Peanut butter toast" saved with "None"). The name never counts the allergen
 * as tried; it only keeps the next first taste away.
 */
const loggedFirsts = (log: FoodLog, tz: string) =>
  [...log.allergens.flatMap(firstTastes), ...log.foods.filter((f) => firstByName(f.food, log)).flatMap((f) => [f.firstAt, f.lastAt])].map((at) => dayNo(ymdInZone(new Date(at), tz))).filter((n) => Number.isFinite(n));

/**
 * Of the plan's seven days, those a first taste of this idea's allergen may not go on: within
 * `NEW_ALLERGEN_GAP_DAYS` of another first taste, in her log (`loggedFirsts`) or on the plan (a
 * meal that carries or names an allergen that is not in; the idea's own rows left out). None
 * for an idea with no allergen, or whose allergen is in. For the day sheet's idea chips and
 * "Plan it" (`IDEA_GAP`); Fill holds the same gap in the week it proposes.
 */
export function gapDays(recipe: Recipe, log: FoodLog, plan: MealPlan, today: string, tz: string): string[] {
  if (!recipe.allergen || allergenIn(log, recipe.allergen)) return [];
  const firsts = loggedFirsts(log, tz);
  for (const [date, meals] of Object.entries(plan.days)) {
    if (meals.some((m) => m.recipe !== recipe.id && [m.allergen, recipeById(m.recipe)?.allergen, ...named(m.food)].some((a) => a && !allergenIn(log, a)))) firsts.push(dayNo(date));
  }
  return Array.from({ length: PLAN_DAYS }, (_, i) => addDays(today, i)).filter((d) => firsts.some((n) => Math.abs(dayNo(d) - n) < NEW_ALLERGEN_GAP_DAYS));
}

// ---- the rules Fill reads, shared ---------------------------------------------------------------
//
// What `fillWeek` decides from her log before it fills a row, kept at the top of the file so the
// helper's change to the week (lib/food/ask.ts) asks the very same questions: one set of rules.

/** What `fillWeek` reads from her log and the ideas, worked out once. */
export type FillRules = {
  known: Map<string, LoggedFood>;
  loggedAllergens: Set<string>;
  tooSoon: Set<string>;
  kept: LoggedAllergen[];
  keptAllergens: Set<string>;
  offered: Recipe[];
  allergensOf: (m: PlanMeal) => string[];
  mayHold: (m: PlanMeal) => string[];
  firstAllergen: (m: PlanMeal) => boolean;
  again: LoggedFood[];
  mealOfFood: (f: LoggedFood) => PlanMeal;
};

/** The rules Fill reads, worked out once from her log and the ideas (`hold`: new allergens are held, `holdsNew`). The exports below each ask one of them. */
export function fillRules(log: FoodLog, ideas: Recipe[], hold: boolean): FillRules {
  const known = new Map<string, LoggedFood>(log.foods.map((f) => [f.key, f]));
  // In her log: saved with a meal whose name does not set it aside ("Egg yolk" with Egg leaves egg new).
  const loggedAllergens = inLogAllergens(log);
  // Saved with a meal, in any form, that is not clean yet: no first taste of it is proposed either, as before.
  const tooSoon = new Set(log.allergens.filter((a) => a.cleanTimes === 0).map((a) => a.allergen.toLowerCase()));
  const kept = keptIn(log);
  const keptAllergens = new Set(kept.map((a) => a.allergen.toLowerCase()));
  const offered = offeredIdeas(ideas, log, hold);
  const offeredByTitle = new Map(offered.map((r) => [foodKey(r.title), r]));
  const ideaByTitle = new Map(ideas.map((r) => [foodKey(r.title), r]));
  // An idea held for a reaction on record (not only for `hold`): her log may hold its title as a plain food.
  const heldTitles = new Set(ideas.filter((r) => held(r, log, false)).map((r) => foodKey(r.title)));
  /**
   * Every allergen a meal carries, in lower case: its own, its idea's, and for a food in her
   * log all it was ever logged with and the allergen of the idea it is named after. "Plain
   * yoghurt" logged with Soy carries soy by her log and milk by the idea: it is not known which.
   */
  const allergensOf = (m: PlanMeal): string[] => {
    const f = known.get(foodKey(m.food));
    const all = [m.allergen, recipeById(m.recipe)?.allergen, ...(f ? [...f.allergens, ideaByTitle.get(f.key)?.allergen] : [])];
    return [...new Set(all.map((a) => (a ?? "").toLowerCase()).filter(Boolean))];
  };
  /** And what its name may hold (lib/food/names.ts `named`): care only, never an allergen that counts as tried or kept in. */
  const mayHold = (m: PlanMeal) => [...new Set([...allergensOf(m), ...named(m.food)])];
  /** A meal that brings an allergen her log does not hold, by what it carries or by its name: new to her, whatever was saved with it. */
  const firstAllergen = (m: PlanMeal) => mayHold(m).some((a) => !loggedAllergens.has(a));
  // A food she has logged that the plan may hold again: nothing on record for it or for a food with a like name (`pointsAt`: the row it would fill never says a reaction is on record), every allergen it carries or names is in (so none a reaction points at), not on the guide's "Not yet" list (lib/food/names.ts `notYet`), and not too long for the plan.
  const again = log.foods.filter((f) => !f.reacted && mayHold({ food: f.food }).every((a) => keptAllergens.has(a)) && !heldTitles.has(f.key) && !pointsAt({ food: f.food }, log) && !notYet(f.food) && [...f.food].length <= PLAN_FOOD_MAX);
  const mealOfFood = (f: LoggedFood): PlanMeal => {
    const idea = offeredByTitle.get(f.key);
    return idea ? mealOfRecipe(idea) : { food: f.food };
  };
  return { known, loggedAllergens, tooSoon, kept, keptAllergens, offered, allergensOf, mayHold, firstAllergen, again, mealOfFood };
}

/** The allergens a meal of hers counts as in her log for: saved with a meal whose name does not set it aside. Lower case. */
export function inLogAllergens(log: FoodLog): Set<string> {
  return new Set(log.allergens.filter((a) => counting(a).length > 0).map((a) => a.allergen.toLowerCase()));
}

/** An allergen that is in: a clean meal with it that counts (`tried`), and no reaction on record that points at it. None while a reaction cannot be placed. */
function keptIn(log: FoodLog): LoggedAllergen[] {
  if (unplaced(log)) return [];
  const reacted = reactedAllergens(log);
  return log.allergens.filter((a) => tried(a) && !reacted.has(a.allergen.toLowerCase()));
}

/** The allergens that are in (`keptIn`), in lower case. */
export function keptAllergens(log: FoodLog): Set<string> {
  return new Set(keptIn(log).map((a) => a.allergen.toLowerCase()));
}

/** The ideas Fill may propose: not held (`held` asks `pointsAt` of the idea's own meal: a food dropped for a like name does not come back as the idea, nor one her log holds under its title with an allergen a reaction points at). */
export function offeredIdeas(ideas: Recipe[], log: FoodLog, hold: boolean): Recipe[] {
  return ideas.filter((r) => !held(r, log, hold));
}

/** Every allergen a meal carries, in lower case, as Fill reads it (`fillRules`). `ideas` names the ideas a food in her log may be called after. */
export function allergensOf(meal: PlanMeal, log: FoodLog, ideas: Recipe[]): string[] {
  return fillRules(log, ideas, false).allergensOf(meal);
}

/** And what its name may hold, as Fill reads it. */
export function mayHold(meal: PlanMeal, log: FoodLog, ideas: Recipe[]): string[] {
  return fillRules(log, ideas, false).mayHold(meal);
}

/** A meal that brings an allergen her log does not hold, by what it carries or by its name. */
export function firstAllergenIn(meal: PlanMeal, log: FoodLog, ideas: Recipe[]): boolean {
  return fillRules(log, ideas, false).firstAllergen(meal);
}

/** Fill's "a food again" (rule 4): her logged foods the plan may hold again. Newest first, as `log.foods`. */
export function againFoods(log: FoodLog, ideas: Recipe[]): LoggedFood[] {
  return fillRules(log, ideas, false).again;
}

/** The meal Fill plans for a logged food: the offered idea of that title, else the food alone, with no allergen. */
export function mealOfFood(f: LoggedFood, log: FoodLog, ideas: Recipe[], hold: boolean): PlanMeal {
  return fillRules(log, ideas, hold).mealOfFood(f);
}

/** What was new to her on a day in her log: a food first logged then, or an allergen (under a name she already had, too). */
export function firstLoggedOn(log: FoodLog, date: string, tz: string): number {
  const onDay = (iso: string) => ymdInZone(new Date(iso), tz) === date;
  return log.foods.filter((f) => onDay(f.firstAt)).length + log.allergens.filter((a) => firstTastes(a).some(onDay)).length;
}

/** A row of the week that breaks one of Fill's limits (P19): which, on which day, which row, and its food (`foodKey`). "watch": a new thing before the next new food's day (P30). */
export type WeekBreak = { rule: "new" | "running" | "twice" | "watch"; date: string; row: number; food: string };

/** With the new-food watch on, new foods are this many days apart at least: one every 3 days (P19, Mido's choice 6). */
export const NEW_FOOD_GAP_DAYS = 3;

/** What was new to her on a day in her log, counted by parts (the new-food watch's reading): a part first eaten then, or an allergen first tasted. */
function newThingsOn(log: FoodLog, date: string, tz: string): number {
  const seen: string[] = [];
  let n = 0;
  for (const m of log.facts ?? []) {
    if (m.refused) continue;
    for (const p of foodParts(m.food)) {
      if (seen.some((x) => samePart(x, p))) continue;
      seen.push(p);
      if (ymdInZone(new Date(m.t), tz) === date) n += 1;
    }
  }
  return n + log.allergens.filter((a) => firstTastes(a).some((at) => ymdInZone(new Date(at), tz) === date)).length;
}

/**
 * Which rows of the week are new to her, counted as `fillWeek` counts them: a meal that brings
 * an allergen her log does not hold (`firstAllergen`), or a food not in her log, not planned on
 * an earlier day of the week, and (on the first day) not logged today. With it, for each day,
 * how many new things the day holds: its new rows, and on the first day what was first logged
 * that day; and whether the day before the week had one. Only the seven days given are read.
 *
 * With `newFrom` (the new-food watch on: the next new food's day, P30) a row is new when its food
 * has a part in no meal of her log nor planned before it (lib/food/watch.ts `newParts`), and
 * counts once per new part, so a meal of two new foods is a day of two new things; and `before`
 * looks back `NEW_FOOD_GAP_DAYS - 1` days (`beforeDays[0]` is the day before the week).
 */
export function weekNew(week: PlanDay[], log: FoodLog, ideas: Recipe[], tz: string, newFrom?: string): { rows: boolean[][]; count: number[]; before: boolean; beforeDays: boolean[] } {
  const { known, firstAllergen } = fillRules(log, ideas, false);
  const watch = newFrom !== undefined;
  const introduced = new Set<string>();
  const planned: string[] = [];
  const rows: boolean[][] = [];
  const count: number[] = [];
  for (const [d, day] of week.entries()) {
    const today = new Set<string>(d === 0 ? log.foods.filter((f) => ymdInZone(new Date(f.lastAt), tz) === day.date).map((f) => f.key) : []);
    let n = d === 0 ? (watch ? newThingsOn(log, day.date, tz) : firstLoggedOn(log, day.date, tz)) : 0;
    const dayParts: string[] = [];
    const flags = day.rows.map((r) => {
      if (!r.meal) return false;
      const key = foodKey(r.meal.food);
      let isNew: boolean;
      if (watch) {
        const parts = newParts(r.meal.food, log, [...planned, ...dayParts]);
        dayParts.push(...foodParts(r.meal.food));
        isNew = parts.length > 0 || firstAllergen(r.meal);
        n += Math.max(parts.length, isNew ? 1 : 0);
      } else {
        isNew = (!known.has(key) && !introduced.has(key) && !today.has(key)) || firstAllergen(r.meal);
        if (isNew) n += 1;
      }
      today.add(key);
      return isNew;
    });
    rows.push(flags);
    count.push(n);
    for (const key of today) introduced.add(key);
    planned.push(...dayParts);
  }
  const first = week[0]?.date;
  const beforeDays = !first ? [] : watch ? Array.from({ length: NEW_FOOD_GAP_DAYS - 1 }, (_, i) => newThingsOn(log, addDays(first, -(i + 1)), tz) > 0) : [firstLoggedOn(log, addDays(first, -1), tz) > 0];
  return { rows, count, before: beforeDays[0] ?? false, beforeDays };
}

/**
 * Every planned row that is part of a broken Fill limit (P19), counted as `fillWeek` counts
 * (`weekNew`). "new": a day with more than one new thing (each new row of it). "running": a day
 * with a new thing next to a day with one (the new rows of both; the day before the week, read
 * from her log, counts for the first day); with `newFrom`, within `NEW_FOOD_GAP_DAYS - 1` days of
 * one. "watch" (with `newFrom` only): a new row on a day before the next new food's day. "twice":
 * the same food twice on a day (each row after the first). Like `fillWeek` it reads only the seven
 * days given: a stored day after them is not "the day after" the last.
 */
export function weekBreaks(week: PlanDay[], log: FoodLog, ideas: Recipe[], tz: string, newFrom?: string): WeekBreak[] {
  const { rows, count, beforeDays } = weekNew(week, log, ideas, tz, newFrom);
  const gap = newFrom !== undefined ? NEW_FOOD_GAP_DAYS - 1 : 1;
  const out: WeekBreak[] = [];
  const name = (rule: WeekBreak["rule"], d: number, row: number) => out.push({ rule, date: week[d].date, row, food: foodKey(week[d].rows[row].meal?.food ?? "") });
  const newRows = (d: number) => rows[d].flatMap((isNew, row) => (isNew ? [row] : []));
  const had = (i: number) => (i >= 0 ? count[i] > 0 : (beforeDays[-i - 1] ?? false));
  for (const [d, day] of week.entries()) {
    if (count[d] > 1) for (const row of newRows(d)) name("new", d, row);
    if (newFrom !== undefined && day.date < newFrom) for (const row of newRows(d)) name("watch", d, row);
    if (count[d] > 0) {
      for (let j = 1; j <= gap; j++) {
        if (!had(d - j)) continue;
        for (const row of newRows(d)) name("running", d, row);
        if (d - j >= 0) for (const row of newRows(d - j)) name("running", d - j, row);
      }
    }
    const seen = new Set<string>();
    day.rows.forEach((r, row) => {
      if (!r.meal) return;
      const key = foodKey(r.meal.food);
      if (seen.has(key)) name("twice", d, row);
      seen.add(key);
    });
  }
  return out;
}

/**
 * Of the plan's seven days, those an idea with a new part may not go on while the new-food watch
 * runs (P30, P19): before the next new food's day (`newFrom`), and within
 * `NEW_FOOD_GAP_DAYS - 1` days of another planned new food or of a day her log had one. The twin
 * of `gapDays`. None for an idea with no new part.
 */
export function newFoodNotOn(recipe: Recipe, log: FoodLog, plan: MealPlan, today: string, newFrom: string, tz: string): string[] {
  if (newParts(recipe.title, log).length === 0) return [];
  const firsts: number[] = [];
  for (const [date, meals] of Object.entries(plan.days)) if (meals.some((m) => m.recipe !== recipe.id && newParts(m.food, log).length > 0)) firsts.push(dayNo(date));
  for (let i = 1; i < NEW_FOOD_GAP_DAYS; i++) if (newThingsOn(log, addDays(today, -i), tz) > 0) firsts.push(dayNo(addDays(today, -i)));
  return Array.from({ length: PLAN_DAYS }, (_, i) => addDays(today, i)).filter((d) => d < newFrom || firsts.some((n) => Math.abs(dayNo(d) - n) < NEW_FOOD_GAP_DAYS));
}

/** The plan's days W7 goes under (P34): a meal with two new parts, or a new part on a day before the next new food's day. */
export function twoNewDays(plan: MealPlan, log: FoodLog, today: string, newFrom: string): string[] {
  return Array.from({ length: PLAN_DAYS }, (_, i) => addDays(today, i)).filter((d) => (plan.days[d] ?? []).some((m) => {
    const n = newParts(m.food, log).length;
    return n >= 2 || (n >= 1 && d < newFrom);
  }));
}

/**
 * Meals for the empty rows of a week (lib/food/plan.ts `planWeek`), for a parent to look at
 * and then save or not: nothing here is stored. A row a parent filled is never changed.
 *
 * The rules, in the order a row is tried against them (docs/HEALTH_CLAIMS.md, P6 to P9 and P19):
 *   1. A new allergen: only in the day's first row, on a day with no other new food, with
 *      none the day before and none planned for the day after, once `FOODS_BEFORE_ALLERGENS`
 *      foods are logged, `NEW_ALLERGEN_GAP_DAYS` days from any other first allergen (in her
 *      log or in the week), never while one is held (`held`), and only with a food she
 *      already eats (`carrierLogged`). Ideas are taken in their own order: egg and peanut
 *      first.
 *   2. An allergen that is in, with a clean meal and no reaction on record that points at it
 *      (`reactedAllergens`), is kept in: once in the week, as a food she logged with it, else
 *      as an idea.
 *   3. A new idea with no allergen: one new food a day at most, with none the day before and
 *      none planned for the day after.
 *   4. A food again: one she has logged with nothing on record for it or for a food with a
 *      like name (`pointsAt`), or an idea already in the week; the one planned least this
 *      week, never twice in a day, and not two days running where another will do. Never a
 *      food that carries an allergen which is not in: all it was ever logged with, and the
 *      allergen of the idea it is named after ("Plain yoghurt" logged with Soy carries both).
 * An idea whose name is near a reaction on record is not proposed by any rule (`held`). A food's name is
 * read too (lib/food/names.ts): one that may hold an allergen which is not in is a first taste
 * for rule 1's gap, in her log or typed on the plan, and is not proposed again by rule 4; one
 * the guide's "Not yet" list rules out is never proposed; and while a reaction cannot be placed
 * (`unplaced`) nothing with an allergen is proposed at all.
 * A row nothing fits stays empty. Of the first day (today), as many empty rows as meals were
 * logged outside the plan (`eatenToday`), from the top, are left alone: those meals are
 * eaten, and nothing logged today is proposed again for today. "New" is a food not logged
 * under this name, or a meal whose allergen is not in her log; a food or an allergen first
 * logged today or yesterday counts as that day's new food. With her log unread or cut at the cap nothing is
 * proposed: what is new to her cannot be known.
 * With the new-food watch on (`newFrom`, P30 and P19 as reworded): "new" is a food with a part not
 * in her log (lib/food/watch.ts `newParts`); one new food a day at most, none within 2 days of
 * another new food (one every 3 days, `NEW_FOOD_GAP_DAYS`), none before the next new food's day,
 * and never a meal with two new foods (P34).
 */
export function fillWeek(week: PlanDay[], ideas: Recipe[], log: FoodLog, opts: { hold: boolean; tz: string; /** Meals logged today that no planned row counts: that many of today's empty rows, from the top, are behind her. */ eatenToday?: number; /** The next new food's day, with the new-food watch on (P30): new foods only from it, at least `NEW_FOOD_GAP_DAYS` apart, never two new parts in one meal. */ newFrom?: string }): Proposal[] {
  if (!log.complete) return [];
  const rules = fillRules(log, ideas, opts.hold);
  const { known, loggedAllergens, tooSoon, kept, keptAllergens, offered, allergensOf, firstAllergen, again } = rules;
  const mealOfFood = rules.mealOfFood;
  // With the new-food watch on, what is new is counted by parts (lib/food/watch.ts `newParts`).
  const watch = opts.newFrom !== undefined;
  const plannedParts: string[] = [];

  // The week as it stands: how often each food is planned, which allergens it carries, and the days of first allergens.
  const uses = new Map<string, number>();
  const weekAllergens = new Set<string>();
  const firstAllergenDays = loggedFirsts(log, opts.tz);
  const count = (m: PlanMeal, date: string) => {
    const key = foodKey(m.food);
    uses.set(key, (uses.get(key) ?? 0) + 1);
    for (const a of allergensOf(m)) {
      if (!loggedAllergens.has(a) && !weekAllergens.has(a)) firstAllergenDays.push(dayNo(date));
      weekAllergens.add(a);
    }
    // A food whose name may hold an allergen that is not in is a first taste on its day, whatever it was planned with.
    if (named(m.food).some((a) => !loggedAllergens.has(a))) firstAllergenDays.push(dayNo(date));
  };
  for (const day of week) for (const r of day.rows) if (r.meal) count(r.meal, day.date);

  const proposals: Proposal[] = [];
  // Foods planned on the days before, so a food that is new on Monday is not "new" again on Wednesday.
  const introduced = new Set<string>();
  let before = new Set<string>();
  const onDay = (iso: string, date: string) => ymdInZone(new Date(iso), opts.tz) === date;
  const firstLogged = (date: string) => firstLoggedOn(log, date, opts.tz);
  // What a parent already planned, day by day, that is new to her: the day before such a day takes no new food either.
  const plannedNew: boolean[] = [];
  const seen = new Set<string>();
  const seenParts: string[] = [];
  for (const day of week) {
    const meals = day.rows.flatMap((r) => (r.meal ? [r.meal] : []));
    plannedNew.push(meals.some((m) => firstAllergen(m) || (watch ? newParts(m.food, log, seenParts).length > 0 : !known.has(foodKey(m.food)) && !seen.has(foodKey(m.food)))));
    for (const m of meals) {
      seen.add(foodKey(m.food));
      seenParts.push(...foodParts(m.food));
    }
  }
  let newDayBefore = week.length > 0 && firstLogged(addDays(week[0].date, -1)) > 0;
  // With the watch: the days that hold a new thing, by index (-1 and -2 are the days before the week, from her log).
  const newDays = new Set<number>();
  if (watch && week.length > 0) for (let i = 1; i < NEW_FOOD_GAP_DAYS; i++) if (newThingsOn(log, addDays(week[0].date, -i), opts.tz) > 0) newDays.add(-i);
  for (const [d, day] of week.entries()) {
    // The foods of the day: planned, proposed, and on the first day what was logged today.
    const today = new Set<string>(d === 0 ? log.foods.filter((f) => onDay(f.lastAt, day.date)).map((f) => f.key) : []);
    let newToday = d === 0 ? (watch ? newThingsOn(log, day.date, opts.tz) : firstLogged(day.date)) : 0;
    const todayParts: string[] = [];
    // The new parts a meal would bring on this day (with the watch).
    const partsOf = (m: PlanMeal) => newParts(m.food, log, [...plannedParts, ...todayParts]);
    const isNew = (key: string) => !known.has(key) && !introduced.has(key) && !today.has(key);
    // How many new things a meal brings on this day.
    const newIn = (m: PlanMeal) => (watch ? Math.max(partsOf(m).length, firstAllergen(m) ? 1 : 0) : isNew(foodKey(m.food)) || firstAllergen(m) ? 1 : 0);
    for (const r of day.rows) {
      if (!r.meal) continue;
      const key = foodKey(r.meal.food);
      newToday += newIn(r.meal);
      today.add(key);
      todayParts.push(...foodParts(r.meal.food));
    }
    const take = (row: number, meal: PlanMeal, tag: Proposal["tag"]) => {
      const key = foodKey(meal.food);
      newToday += newIn(meal);
      today.add(key);
      todayParts.push(...foodParts(meal.food));
      count(meal, day.date);
      proposals.push({ date: day.date, row, meal, tag });
    };
    // With the watch: an idea is new by its parts, and never brings two.
    const ideaNew = (i: Recipe) => (watch ? partsOf(mealOfRecipe(i)).length > 0 : isNew(foodKey(i.title)));
    const oneNewAtMost = (i: Recipe) => !watch || partsOf(mealOfRecipe(i)).length <= 1;
    let behind = d === 0 ? Math.max(0, Math.floor(opts.eatenToday ?? 0)) : 0;
    day.rows.forEach((r, row) => {
      if (r.meal) return;
      if (behind > 0) return void (behind -= 1);
      // A new food fits the day: it has none, the day before had none, and none is planned for the day after.
      const roomForNew = watch
        ? newToday === 0 && day.date >= opts.newFrom! && Array.from({ length: NEW_FOOD_GAP_DAYS - 1 }, (_, i) => i + 1).every((j) => !newDays.has(d - j) && !plannedNew[d + j])
        : newToday === 0 && !newDayBefore && !plannedNew[d + 1];
      // 1. A new allergen.
      if (row === 0 && roomForNew && known.size >= FOODS_BEFORE_ALLERGENS && firstAllergenDays.every((n) => Math.abs(dayNo(day.date) - n) >= NEW_ALLERGEN_GAP_DAYS)) {
        const idea = offered.find((i) => i.allergen && !loggedAllergens.has(i.allergen.toLowerCase()) && !tooSoon.has(i.allergen.toLowerCase()) && !weekAllergens.has(i.allergen.toLowerCase()) && carrierLogged(i, log) && oneNewAtMost(i));
        if (idea) return take(row, mealOfRecipe(idea), "new");
      }
      // 2. An allergen kept in.
      for (const a of kept) {
        const k = a.allergen.toLowerCase();
        if (weekAllergens.has(k)) continue;
        const food = again.find((f) => allergensOf({ food: f.food }).includes(k) && !today.has(f.key));
        const idea = food ? null : offered.find((i) => i.allergen?.toLowerCase() === k && !today.has(foodKey(i.title)) && (!ideaNew(i) || (roomForNew && oneNewAtMost(i))));
        if (food) return take(row, mealOfFood(food), "kept");
        if (idea) return take(row, mealOfRecipe(idea), "kept");
      }
      // 3. A new idea with no allergen.
      if (roomForNew) {
        const idea = offered.find((i) => !i.allergen && ideaNew(i) && oneNewAtMost(i));
        if (idea) return take(row, mealOfRecipe(idea), "new");
      }
      // 4. A food again: hers first, then the ideas already in the week. An allergen with no clean meal yet is not repeated here.
      const pool: PlanMeal[] = [...again.map(mealOfFood), ...offered.filter((i) => introduced.has(foodKey(i.title)) && !known.has(foodKey(i.title))).map(mealOfRecipe)].filter((m) => !today.has(foodKey(m.food)) && allergensOf(m).every((a) => keptAllergens.has(a)) && (!watch || partsOf(m).length === 0));
      const rested = pool.filter((m) => !before.has(foodKey(m.food)));
      const from = rested.length > 0 ? rested : pool;
      let best: PlanMeal | null = null;
      for (const m of from) if (!best || (uses.get(foodKey(m.food)) ?? 0) < (uses.get(foodKey(best.food)) ?? 0)) best = m;
      if (best) return take(row, best, null);
    });
    for (const key of today) introduced.add(key);
    plannedParts.push(...todayParts);
    before = today;
    newDayBefore = newToday > 0;
    if (newToday > 0) newDays.add(d);
  }
  return proposals;
}

// ---- the shopping list --------------------------------------------------------------------------

/** One thing to buy, and the first day of the plan that needs it. */
export type BuyItem = { item: string; date: string };

/**
 * What the plan's seven days need, each thing once, in the order it is first needed: an
 * idea's own shopping names, and a food planned by hand as it was typed. `plan` is read with
 * its recipe rows (`readPlan`, `recipeRows`). `skip` leaves a meal off the list: one a
 * reaction on record rules out (`ruledOut`), which nobody should shop for.
 */
export function buyList(plan: MealPlan, today: string, skip?: (meal: PlanMeal) => boolean): BuyItem[] {
  const items: BuyItem[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < PLAN_DAYS; i++) {
    const date = addDays(today, i);
    for (const meal of plan.days[date] ?? []) {
      if (skip?.(meal)) continue;
      for (const item of recipeById(meal.recipe)?.buy ?? [meal.food]) {
        const key = foodKey(item);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        items.push({ item, date });
      }
    }
  }
  return items;
}
