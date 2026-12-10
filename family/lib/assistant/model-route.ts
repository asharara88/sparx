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
 *   2. a log line, in any language or script, whatever the member's language: light. A log
 *      line is one short sentence (at most SHORT_CHARS), first in the chat, with no question
 *      mark of any script and no question word at its start, that shows it is a log: an
 *      amount with its unit, a clock time, or a log word in one of the carers' languages
 *      (LOG_SIGNS), and no "not", "no" or "barely" of any of them (NEGATIONS): "baby drink
 *      120ml milk", "tulog na si baby", "ህፃኑ ተኝቷል". A short line with no log sign is not a
 *      log line and goes on to the rules below (not in English: top). Any skill may have
 *      matched but illness and crying, which rule 1 has already sent up. Its model call is
 *      booked in its own daily lane
 *      (laneFor, assistant_reserve's p_lane 'log'), so a carer logging all day does not use
 *      up the home's questions.
 *   3. a milk photo: light. A brief, digest, story, week note, plan or meal plan change:
 *      standard. A vaccine card
 *      page: top (handwriting and Arabic are the hard part, and a misread date is the risk);
 *      VACCINE_CARD_MODEL, when set, is its model whatever the switch says.
 *   4. a question not in English: top.
 *   5. a short single question about today's log, with no earlier turns and no skill: light.
 *   6. a how-to question with exactly one matched skill: standard.
 *   7. anything else: top.
 *
 * No "@/" imports: the unit tests run it as it is (question-start.ts is pure too).
 */
import { QUESTION } from "./question-start.ts";
import { onlyLogWords } from "./log-words.ts";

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
  /** The home's children's names: a log line may name the child ("Lana drank 120ml"). */
  names?: readonly string[];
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
  "soft spot", "fontanel", "inconsolable", "won't stop crying", "wont stop crying", "crying for", "screaming", "pain", "emergency", "urgent", "ambulance", "hospital", "doctor", "998", "999", "911",
  // Worries with no illness word that a log line could otherwise look like: colour, nappies,
  // eating, a whole day of something.
  "purple", "black", "white poo", "white stool", "poo is white", "poop is white", "pale stool", "yellow eyes", "eyes are yellow", "eyes look yellow", "yellow skin", "skin is yellow", "skin looks yellow", "jaundice",
  "not peeing", "no pee", "hasn't peed", "hasnt peed", "not peed", "spots", "barely", "hardly", "nonstop", "non-stop", "non stop", "all day", "not interested",
  // Arabic
  "حرارة", "حرار", "حمى", "سخونة", "سخون", "ساخن", "طول اليوم", "كل اليوم", "تنفس", "يتنفس", "تتنفس", "قيء", "تقيؤ", "استفراغ", "إسهال", "دم", "طفح", "حساسية", "تشنج", "وقعت", "سقطت", "دواء", "جرعة", "ألم", "مريضة", "مريض", "طوارئ", "مستشفى", "طبيب", "دكتور",
  // Russian
  "температур", "жар", "дыш", "дыхан", "рвот", "тошн", "понос", "кров", "сыпь", "аллерг", "судорог", "упал", "ударил", "лекарств", "доз", "боль", "болит", "болеет", "скорая", "больниц", "врач", "горяч", "весь день", "еле",
  // Tagalog, Swahili and Amharic, the languages a nanny may type in: fever, vomiting, breathing
  // trouble, a fall, blood, a rash or allergy, a seizure. NOT YET CHECKED BY A NATIVE SPEAKER
  // (Mido's step): from dictionaries, word starts as everywhere above; Ethiopic letters are
  // letters (\p{L}), so the word-start rule holds for Amharic too.
  // Tagalog
  // (Bare "suka" is left out: it starts "sukat", a measurement, and also means vinegar; "pantal"
  // is in RED_FLAG_PATTERNS, so "pantalon", trousers, does not count.)
  "lagnat", "nagsuka", "nagsusuka", "magsusuka", "sumuka", "sumusuka", "sinuka", "sinusuka", "isinuka", "isinusuka", "susuka",
  "hirap huminga", "hindi makahinga", "nahulog", "nauntog", "untog", "nabagok", "dugo", "dumudugo", "kombulsyon", "kumbulsyon", "nangisay", "buong araw",
  // Swahili
  "homa", "kupumua", "damu", "upele", "degedege", "siku nzima", // vomiting and a fall: RED_FLAG_PATTERNS
  // Amharic
  "ትኩሳት", "ማስታወክ", "አስታወከ", "ተፋ", "አስመለሰ", "ማስመለስ", "መተንፈስ", "ወደቀ", "ደም", "ሽፍታ", "መንቀጥቀጥ", "ቀኑን ሙሉ",
];

/**
 * Red flags a plain word start cannot hold: Swahili verbs carry their person and tense in front
 * ("a-li-tapika", "a-me-anguka"), and Tagalog "pantal" (a rash) starts "pantalon" (trousers).
 * Same caveat as above: not yet checked by a native speaker.
 */
export const RED_FLAG_PATTERNS: readonly [string, RegExp][] = [
  ["tapika", /tapika/iu],
  ["anguka", /anguka/iu],
  ["pantal", /(?:^|[^\p{L}])pantal(?!on)/iu],
];

const LETTER = /\p{L}/u;

/** Digits of any script as ASCII ("٣٩" is 39), so a temperature or an amount reads the same in every language. */
const DIGIT_ZEROS = [0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0e50, 0x0ed0, 0x0f20, 0x1040, 0x17e0, 0x1810, 0xff10];
export function asciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (d) => {
    const c = d.codePointAt(0)!;
    const zero = DIGIT_ZEROS.find((z) => c >= z && c <= z + 9);
    return zero === undefined ? d : String(c - zero);
  });
}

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

/**
 * Falling asleep is not a fall: "fell asleep", "falling asleep", "fell back asleep", "fell into
 * a nap", where the sleep word comes right after, with at most one of a few sleep words between
 * ("back", "fast", "sound"...). Only these words are taken out before "fell" and "fall" are
 * looked for, so "she fell off the bed and fell asleep" and "she fell over asleep" are still a fall.
 */
const FALL_ASLEEP = /\b(?:fell|falls?|falling|fallen)\s+(?:(?:back|right|fast|sound|straight|finally|quickly)\s+)?(?:asleep|into\s+(?:a\s+)?(?:(?:deep|long|short|quick|little|good)\s+)?(?:nap|sleep|doze))\b/gi;
const FALL_TERMS = new Set(["fell", "fall"]);
/**
 * A wet diaper is the usual thing to log; only few, none or dry ones are a worry. It is a worry
 * when a few-word stands anywhere in the line, before or after it ("hasn't had a wet diaper",
 * "wet diapers only twice since morning", "only a total of two wet diapers"), or a count of one
 * among the three words before it ("1 wet nappy today"). "two wet diapers and a dirty one" is a log.
 */
const WET_TERMS = new Set(["wet napp", "wet diaper"]);
const FEW_WORDS = new Set([
  "no", "few", "fewer", "only", "dry", "just", "any", "zero", "0", "without", "since", "last", "once", "twice", "total",
  "not", "hasn't", "hasnt", "haven't", "havent", "hadn't", "hadnt", "didn't", "didnt", "isn't", "isnt", "never",
]);
const ONE_WORDS = new Set(["one", "1"]);

/** Curly and modifier apostrophes read as straight ones ("hasn’t" is "hasn't"). */
export function straightApostrophes(text: string): string {
  return text.replace(/[\u2018\u2019\u02BC\u2032]/g, "'");
}

/** The term at a word start, with a few-word anywhere in the line or a one just before it. */
function fewWet(text: string, term: string): boolean {
  const t = straightApostrophes(text.toLowerCase());
  const words = (s: string) => s.split(/[^\p{L}\p{N}']+/u).filter(Boolean);
  const anyFew = words(t).some((w) => FEW_WORDS.has(w));
  for (let i = t.indexOf(term); i >= 0; i = t.indexOf(term, i + 1)) {
    if (i > 0 && LETTER.test(t[i - 1])) continue;
    if (anyFew || words(t.slice(0, i)).slice(-3).some((w) => ONE_WORDS.has(w))) return true;
  }
  return false;
}

export function redFlag(question: string): string | null {
  const q = straightApostrophes(asciiDigits(question));
  const noSleepFall = q.replace(FALL_ASLEEP, " ");
  return (
    RED_FLAG_TERMS.find((term) => {
      if (FALL_TERMS.has(term)) return holdsTerm(noSleepFall, term);
      if (WET_TERMS.has(term)) return fewWet(q, term);
      return holdsTerm(q, term);
    }) ??
    RED_FLAG_PATTERNS.find(([, re]) => re.test(q))?.[0] ??
    null
  );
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
/** A question mark in any script: Latin, Arabic, full-width, Ethiopic. */
const QUESTION_MARK = /[?؟？፧]/;
/** Sentence ends in any script; a dot between digits ("38.4", "1.5 oz") is not one. */
const SENTENCE_END = /(?<!\d)\.|\.(?!\d)|[?!؟።？፧]/;
/** The reason ruleTier gives a log line; laneFor books those in their own lane. */
export const LOG_LINE = "a log line";

/** An amount with its unit ("120ml", "4.5 oz", "١٢٠ مل") or a clock time ("2pm", "14:30"); digits already ASCII. */
const AMOUNT = /\d+(?:[.,]\d+)?\s*(?:ml|oz|g|kg|lbs?|cm|mins?|minutes?|hrs?|hours?|h|мл|г|кг|см|мин|مل|ملل|غ|غرام|كغ|سم|ሚሊ)(?!\p{L})/iu;
const CLOCK = /(?:^|[^\d])\d{1,2}(?::\d{2})?\s*(?:am|pm)(?!\p{L})|(?:^|[^\d:])\d{1,2}:\d{2}(?![\d:])/iu;
/**
 * Log words, matched on word starts: feeds, nappies, sleep, waking, food, a bath. English and
 * nanny English, Tagalog, Arabic, Russian, Amharic. Swahili is in SWAHILI_LOG, since its verbs
 * carry the person in front. The Tagalog, Arabic-dialect, Amharic and Swahili words are not yet
 * checked by a native speaker (Mido's step).
 */
export const LOG_SIGNS: readonly string[] = [
  "bottle", "ml", "oz", "feed", "fed", "drink", "drank", "milk", "formula", "breast", "boob", "nursed", "nursing", "latch", "pump", "burp",
  "diaper", "nappy", "nappies", "pampers", "wet", "poo", "pee", "dirty", "change", "sleep", "slept", "nap", "asleep", "awake", "wake", "woke",
  "bath", "ate", "eat", "food", "solids", "puree", "purée", "meal", "snack", "breakfast", "lunch", "dinner", "tummy time", "weigh",
  // Tagalog
  "tulog", "natulog", "nakatulog", "gising", "nagising", "dede", "dumede", "gatas", "kain", "kumain", "lampin", "ihi", "umihi", "tae", "dumumi", "ligo", "naligo", "pinalitan", "palit",
  // Arabic
  "رضع", "رضاع", "شرب", "حليب", "نام", "نوم", "صحي", "صحت", "صحى", "استيقظ", "حفاض", "بامبرز", "غيرت", "تغيير", "براز", "بول", "أكل", "اكل", "حمام", "استحم",
  // Russian
  "бутылоч", "смес", "молок", "грудь", "кормил", "покорм", "выпил", "подгуз", "памперс", "мокр", "какал", "покакал", "пописал", "спит", "спал", "уснул", "заснул", "сон", "проснул", "купал", "поел",
  // Amharic
  "ተኛ", "ተኝ", "ነቃ", "ነቅ", "ጠባ", "ጠጣ", "ወተት", "ዳይፐር", "ሽንት", "ሸና", "በላ", "ታጠበ",
];
/** Swahili: a person and a tense in front of the verb ("a-me-lala", "a-li-nyonya", "ku-lala"); a "ha-" (not) in front does not count. */
const SWAHILI_LOG = /(?:^|[^\p{L}])(?:(?:ku|(?:a|ni|u|tu|m|wa)(?:me|li|na|ta)))(?:lala|amka|nyonya|nywa|kojoa|oga)|(?:^|[^\p{L}])(?:maziwa|nepi|chupa|usingizi)/iu;
/**
 * "Not", "no", "barely", in the same languages: a line that says something did not happen is
 * not logged by the light model ("she didn't drink", "hindi natulog", "не спит"). Word starts
 * where the word stands alone (Amharic says "not" inside the verb, so a negated verb is not a
 * log sign there to begin with; Swahili likewise, see SWAHILI_LOG).
 */
const NEGATIONS = /(?:^|[^\p{L}'])(?:not|no|nothing|none|never|won't|wont|didn't|didnt|doesn't|doesnt|hasn't|hasnt|haven't|havent|isn't|isnt|can't|cant|cannot|refus\p{L}*|barely|hardly|hindi|ayaw|wala|не|нет|ни|ما|لا|لم|لن|مش|مو|ليس|hapana|hataki)(?![\p{L}'])/iu;

/**
 * Question words in the other languages a log line may be written in, anywhere in the line
 * (word order is free there, and a question mark is often left off on a phone): "Когда она
 * уснула", "متى نامت", "natulog na ba siya", "amelala lini", "መቼ ተኛች". English question words
 * at the start are QUESTION's. Some of these also mean other things ("что" is also "that",
 * "ilang" also "a few"); such a line goes on to the old rules, which is the safe side.
 * Not yet checked by a native speaker (Mido's step).
 */
const OTHER_QUESTION = /(?:^|[^\p{L}])(?:когда|сколько|как|какой|какая|что|почему|зачем|где|кто|ли|разве|متى|كم|هل|كيف|ماذا|لماذا|ليش|ليه|وين|أين|اين|فين|شو|ايش|إيش|وش|مين|إمتى|امتى|kailan|ilan|ilang|gaano|paano|bakit|saan|nasaan|sino|ano|ba|lini|ngapi|vipi|wapi|nani|gani|je|nini|መቼ|ስንት|እንዴት|ለምን|የት|ማን|ምን|ወይ)(?!\p{L})/iu;

/** Does the line show it is a log: an amount, a clock time or a log word? */
export function logSign(question: string): boolean {
  const q = asciiDigits(question);
  return AMOUNT.test(q) || CLOCK.test(q) || SWAHILI_LOG.test(q) || LOG_SIGNS.some((w) => holdsTerm(q, w));
}

/**
 * A log line: what a carer types to log something, in any language. One short sentence
 * (1 to SHORT_CHARS characters), first in the chat, no question mark of any script anywhere,
 * no question word at its start (in any of the log languages, anywhere: OTHER_QUESTION), a log sign (logSign) and no negation. Rule 2 also needs that
 * no red-flag term and neither the illness nor the crying skill matched; those are checked
 * before it. A missing question mark alone is not enough: "she pooped black" or "حرارتها
 * عالية" has none, and must not reach the light model.
 */
export function isLogLine(question: string, turns = 0, names: readonly string[] = []): boolean {
  const q = straightApostrophes(question.trim());
  if (turns !== 0 || q.length < 1 || q.length > SHORT_CHARS) return false;
  if (QUESTION_MARK.test(q) || QUESTION.test(q) || OTHER_QUESTION.test(q)) return false;
  if (q.split(SENTENCE_END).filter((s) => s.trim()).length !== 1) return false;
  return logSign(q) && !NEGATIONS.test(q) && onlyLogWords(asciiDigits(q), names);
}

/** What the rules say, whatever the switch says. */
export function ruleTier(input: RouteInput): { tier: Tier; reason: string } {
  const q = (input.question ?? "").trim();
  const skills = input.skills ?? [];
  const top = skills.find((s) => TOP_SKILLS.includes(s));
  if (top) return { tier: "top", reason: `the ${top} skill matched` };
  const flag = q ? redFlag(q) : null;
  if (flag) return { tier: "top", reason: `red-flag term: ${flag}` };
  if (input.kind === "question" && isLogLine(q, input.turns ?? 0, input.names ?? [])) return { tier: "light", reason: LOG_LINE };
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

/**
 * The daily lane a request is booked in (assistant_reserve's p_lane): "log" for a log line the
 * light tier answers, null (the usual lane) for everything else. Only a route routeModel gave
 * from the rules says "a log line": with routing off the reason is "routing is off", and with
 * the eval's model under test it starts "model under test", so both book exactly as before.
 */
export function laneFor(route: Pick<Route, "tier" | "reason">): "log" | null {
  return route.tier === "light" && route.reason === LOG_LINE ? "log" : null;
}

/** A model id the eval may ask for: Claude's own naming, nothing else. */
export function validModelId(id: unknown): id is string {
  return typeof id === "string" && /^claude-[a-z0-9][a-z0-9.-]{2,60}$/.test(id);
}
