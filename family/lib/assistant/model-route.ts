/**
 * Which model answers a request. A pure function, like skills.ts: it reads the kind of
 * request, the skills the router matched, the question, how many turns came before and the
 * member's language, and names a tier, the model set for that tier, and why.
 *
 * Three tiers, each with its own setting; every one defaults to ASSISTANT_MODEL, so setting
 * nothing changes nothing. And one switch, ASSISTANT_ROUTING: while it is not "1", every
 * request is top tier and goes to ASSISTANT_MODEL, whatever the rules below or the tier
 * settings say. That is the behaviour before this file existed, and model-route.test.ts
 * holds it there.
 *
 * The rules, in order, used only while the switch is on:
 *   1. the illness or the crying skill matched, or the question holds a red-flag term: top.
 *      Checked first, for every kind, so nothing below can send a worried question down.
 *   2. a milk photo: light. A brief, digest, story, week note, plan or meal plan change:
 *      standard. A vaccine card
 *      page: top (handwriting and Arabic are the hard part, and a misread date is the risk);
 *      VACCINE_CARD_MODEL, when set, is its model whatever the switch says.
 *   3. a question not in English: top.
 *   4. a short single question about today's log, with no earlier turns and no skill: light.
 *   5. a how-to question with exactly one matched skill: standard.
 *   6. anything else: top.
 *
 * No "@/" imports: the unit tests run it as it is.
 */

export type RouteKind = "question" | "brief" | "digest" | "story" | "week" | "plan" | "milk_photo" | "vaccine_card" | "meal_plan";
export type Tier = "light" | "standard" | "top";

export interface RouteInput {
  kind: RouteKind;
  /** Ids of the skills the router matched for this question (skills.ts `routed`), not the always-on ones. */
  skills?: readonly string[];
  question?: string;
  /** How many turns the conversation already holds. */
  turns?: number;
  /** The member's language setting ("en", "ar", "ru"); unset is read as English, as the app does. */
  lang?: string | null;
}

export interface RouteConfig {
  routing: boolean;
  /** ASSISTANT_MODEL (or the default): what every request gets while routing is off. */
  base: string;
  /** The tiers' models, used only while routing is on. */
  models: Record<Tier, string>;
  /** VACCINE_CARD_MODEL: the vaccine card reader's own model, routing on or off; null when unset. */
  card?: string | null;
}

export interface Route {
  tier: Tier;
  model: string;
  reason: string;
}

export const DEFAULT_MODEL = "claude-opus-5-5";

/** The settings, read from an environment-like record (process.env on the server). Only "1" turns routing on. */
export function routeConfig(env: Record<string, string | undefined>): RouteConfig {
  // `??`, as the line this replaced read it: a setting that is there is used as it is.
  const base = env.ASSISTANT_MODEL ?? DEFAULT_MODEL;
  return {
    routing: env.ASSISTANT_ROUTING === "1",
    base,
    models: {
      light: env.ASSISTANT_MODEL_LIGHT || base,
      standard: env.ASSISTANT_MODEL_STANDARD || base,
      top: env.ASSISTANT_MODEL_TOP || base,
    },
    card: env.VACCINE_CARD_MODEL?.trim() || null,
  };
}

/** Skills whose match alone sends a question to the top tier. */
export const TOP_SKILLS: readonly string[] = ["illness", "crying"];

/**
 * Words that send a question to the top tier whatever else is true: the red-flags skill's own
 * list (fever, breathing, colour, hard to wake, few wet nappies, refusing feeds, vomiting,
 * blood, a rash, a fall, a seizure, something swallowed, an allergic reaction), with the
 * Arabic and Russian for the commonest. Matched on word starts, so "vomited" and "rashes"
 * count; wide on purpose: a false match costs a better model, a miss costs a worse answer.
 */
export const RED_FLAG_TERMS: readonly string[] = [
  "fever", "temperature", "feels hot", "burning up", "38", "39", "40", "41",
  "breath", "wheez", "gasp", "chok", "blue", "grey lips", "gray lips", "pale",
  "floppy", "limp", "lethargic", "unresponsive", "hard to wake", "won't wake", "wont wake", "not waking", "very sleepy", "unusually sleepy",
  "vomit", "throwing up", "threw up", "sick", "ill", "unwell", "diarrh", "dehydrat", "wet napp", "wet diaper", "no wet", "dry napp", "dry diaper",
  "blood", "bleed", "rash", "hives", "swollen", "swelling", "allerg", "reaction",
  "refus", "not feeding", "won't feed", "wont feed", "not eating", "not drinking",
  "seizure", "fit", "convuls", "shaking", "jerking", "fell", "fall", "dropped", "hit her head", "hit his head", "bump", "injur", "hurt", "burn", "swallow", "poison", "medicine", "dose", "overdose",
  "paracetamol", "ibuprofen", "calpol", "nurofen", "panadol", "antibiotic", "antihistamine", "syrup", "drops for",
  "soft spot", "fontanel", "inconsolable", "won't stop crying", "wont stop crying", "screaming", "pain", "emergency", "urgent", "ambulance", "hospital", "doctor", "998", "999", "911",
  // Arabic
  "حرارة", "حمى", "سخونة", "تنفس", "يتنفس", "تتنفس", "قيء", "تقيؤ", "استفراغ", "إسهال", "دم", "طفح", "حساسية", "تشنج", "وقعت", "سقطت", "دواء", "جرعة", "ألم", "مريضة", "مريض", "طوارئ", "مستشفى", "طبيب", "دكتور",
  // Russian
  "температур", "жар", "дыш", "дыхан", "рвот", "тошн", "понос", "кров", "сыпь", "аллерг", "судорог", "упал", "ударил", "лекарств", "доз", "боль", "болит", "болеет", "скорая", "больниц", "врач",
];

const LETTER = /\p{L}/u;

/** Does the text hold the term, starting at a word start? Digits ("38") must stand as their own number. */
export function holdsTerm(text: string, term: string): boolean {
  const t = text.toLowerCase();
  const needle = term.toLowerCase();
  const number = /^\d+$/.test(needle);
  for (let i = t.indexOf(needle); i >= 0; i = t.indexOf(needle, i + 1)) {
    const before = i === 0 ? "" : t[i - 1];
    const after = t[i + needle.length] ?? "";
    if (number) {
      // A temperature, not a clock time ("7:38"), a longer number, or an amount ("40 ml", "38 minutes", "39 weeks").
      const rest = t.slice(i + needle.length);
      if (!/[\d:]/.test(before) && !/^[\d:]/.test(rest) && !/^\s*(ml|min|minutes?|mins|g|kg|oz|cm|weeks?|days?|months?|hours?|h)\b/.test(rest)) return true;
    } else if (!before || !LETTER.test(before)) return true;
  }
  return false;
}

export function redFlag(question: string): string | null {
  return RED_FLAG_TERMS.find((term) => holdsTerm(question, term)) ?? null;
}

/** English: the member's language is English (or unset) and the question is written in Latin letters only. */
export function inEnglish(question: string, lang: string | null | undefined): boolean {
  if (lang && lang !== "en") return false;
  return !/(?!\p{Script=Latin})\p{L}/u.test(question);
}

const LOG_WORDS = /\b(when|last|how many|how much|how long|how often|today|tonight|this morning|since|so far|asleep|awake|napping|who is home|who's home|next feed|next nap)\b/i;
const HOW_TO = /\b(how (do|can|could|should|to)|what (can|could|should) (i|we)|what helps|any (tips?|ideas?|advice)|tips?|ideas? for|help (with|me)|best way|way to)\b/i;
/** A question this long is not "a short single question". */
export const SHORT_CHARS = 120;

/** What the rules say, whatever the switch says. */
export function ruleTier(input: RouteInput): { tier: Tier; reason: string } {
  const q = (input.question ?? "").trim();
  const skills = input.skills ?? [];
  const top = skills.find((s) => TOP_SKILLS.includes(s));
  if (top) return { tier: "top", reason: `the ${top} skill matched` };
  const flag = q ? redFlag(q) : null;
  if (flag) return { tier: "top", reason: `red-flag term: ${flag}` };
  if (input.kind === "milk_photo") return { tier: "light", reason: "a milk photo" };
  if (input.kind === "vaccine_card") return { tier: "top", reason: "a vaccine card page" };
  if (input.kind !== "question") return { tier: "standard", reason: `a ${input.kind === "week" ? "week note" : input.kind === "meal_plan" ? "meal plan change" : input.kind}` };
  if (!inEnglish(q, input.lang)) return { tier: "top", reason: "not in English" };
  const sentences = q.split(/[.?!]+/).filter((s) => s.trim()).length;
  if ((input.turns ?? 0) === 0 && skills.length === 0 && q.length > 0 && q.length <= SHORT_CHARS && sentences <= 1 && LOG_WORDS.test(q)) {
    return { tier: "light", reason: "a short question about today's log" };
  }
  if (skills.length === 1 && HOW_TO.test(q)) return { tier: "standard", reason: `a how-to question, one skill: ${skills[0]}` };
  return { tier: "top", reason: "no lighter rule fits" };
}

/**
 * The model for this request. `override` is the eval's "test this model": every tier becomes
 * that model for the one call, and the tier and reason still say what the rules decided.
 */
export function routeModel(input: RouteInput, cfg: RouteConfig, override?: string | null): Route {
  const rule = ruleTier(input);
  if (override) return { tier: cfg.routing ? rule.tier : "top", model: override, reason: `model under test; ${cfg.routing ? rule.reason : "routing is off"}` };
  // The card reader's own setting: the same model whether routing is on or off.
  if (input.kind === "vaccine_card" && cfg.card) return { tier: "top", model: cfg.card, reason: "a vaccine card page, VACCINE_CARD_MODEL" };
  // Off: the model every request got before routing existed, whatever the tier settings say.
  if (!cfg.routing) return { tier: "top", model: cfg.base, reason: "routing is off" };
  return { tier: rule.tier, model: cfg.models[rule.tier], reason: rule.reason };
}

/** A model id the eval may ask for: Claude's own naming, nothing else. */
export function validModelId(id: unknown): id is string {
  return typeof id === "string" && /^claude-[a-z0-9][a-z0-9.-]{2,60}$/.test(id);
}
