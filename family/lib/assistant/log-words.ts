/**
 * The words a log line may be made of. A typed line is a log line for the light tier only when
 * every word in it is one of these (after amounts and clock times are read and taken out), or the
 * name of a child in the home. Any other word ("only", "hot", "tylenol", "enough", "мало", "مافي",
 * "lang", "kidogo", "ትንሽ") sends the line on to the old rules, which pick a stronger model: the
 * worst case is a dearer answer, never a worry read as a plain log.
 *
 * A list of what may be said, not of what must not: worries can be put in endless ways in six
 * languages, and a list of worry words never caught them all (review of PR 226, two rounds).
 * The numbers are read too, since the words alone cannot tell a log from a worry: a bare number
 * (a temperature, "she was 102"), a count ("pee 1 times", "poo 12x"), a long sleep, a tiny feed
 * or a day's total is not a plain log.
 *
 * Pure, no imports. The Tagalog, Arabic-dialect, Russian, Swahili and Amharic words have not been
 * checked by a native speaker (Mido's step); a missing word only costs a dearer model.
 */

const words = (s: string) => new Set(s.trim().split(/\s+/));

/** English and nanny English, whole words. */
const EN = words(`
  bottle bottles feed feeds fed feeding drink drinks drank drinking drunk milk formula breast breastfed breastfeed breastfeeding
  boob nursed nurse nursing latch latched pump pumped pumping burp burped burping side sides left right both full
  diaper diapers nappy nappies pampers wet poo poos pooed poop poops pooped poopy pee pees peed dirty change changed changing
  fell fall falls falling sleep sleeps sleeping slept nap naps napping napped asleep awake wake wakes waking woke woken back bed bedtime
  bath bathed bathing ate eat eats eating food solids puree purée meal snack breakfast lunch dinner tummytime mat weigh weighed weight length
  banana apple pear avocado carrot carrots potato sweet tomato rice cereal oats porridge yogurt yoghurt egg chicken fish bread pasta
  broccoli peas mango berries
  one two three four five six seven eight nine ten eleven twelve
  morning afternoon evening night now ago log
  i she he her his him baby bb babe madam maam the a an and at on of with from to for after before
  started start finished finish ended end gave give given had has have took take is was
`);

/** Tagalog and Taglish, whole words (the English ones above count too). */
const TL = words(`
  tulog natulog nakatulog matutulog natutulog gising nagising dede dumede nagdede gatas bote kain kumain kinain saging lugaw
  lampin ihi umihi tae dumumi ligo naligo pinaliguan pinalitan palit nagpalit nag sukat ulo pantalon damit
  na si ng ang sa siya niya ni ko nang mga kanina pa alas
`);

/** Russian: word starts for the log words (minus the words that only start like one), whole words for the small ones. */
const RU_STEMS = [
  "бутылоч", "смес", "молок", "грудь", "груди", "кормил", "покорм", "выпил", "подгуз", "памперс", "мокр", "какал", "покакал",
  "пописал", "спит", "спал", "уснул", "заснул", "проснул", "купал", "искупал", "поел", "поменял", "каш",
];
const RU_NOT = ["мокрот"]; // мокрота: phlegm
const RU = words(`сон ел ела она он малыш малышка ребенок ребёнок в во на и с после утром утра днем днём дня вечером вечера ночью сейчас вес`);

/**
 * Arabic stems, matched after one prefix (و ف ب ل), "ال", and one suffix are taken off. Units
 * are read with their number, never here ("ملت", fed up, is not "مل"), and the words that are
 * also something else are left out: صح (right?), صحي (healthy), غير (other, only).
 */
const AR = words(`
  رضع رضاع رضاعة رضعة شرب حليب نام نوم نايم صحت صحيت صحى استيقظ حفاض بامبرز غيرت تغيير براز بول عمل أكل اكل موز ثدي
  حمام استحم وزن كيلو ساعة ساعتين صبح
  هي هو بيبي طفل طفلة من في على و ثم الحين الآن صباحا صباح مساء ليل ظهر
`);
const AR_PREFIX = ["و", "ف", "ب", "ل"];
const AR_SUFFIX = ["ات", "ين", "وا", "ها", "ت", "ه", "ي", "ة"];

/** Swahili: a person and a tense in front of the verb ("a-me-lala"); a "ha-" (not) in front does not count. */
const SW_VERB = /^(?:ku|(?:a|ni|u|tu|m|wa)(?:me|li|na|ta)(?:ku)?)(?:lala|amka|nyonya|nywa|kojoa|oga|la)$/u;
const SW = words(`maziwa nepi chupa usingizi mtoto saa dakika asubuhi mchana wa ndizi`);

/** Amharic: word starts for the log words (a negative verb starts with አል, so it never matches), whole words for the rest. */
const AM_STEMS = ["ተኛ", "ተኝ", "ነቃ", "ነቅ", "ጠባ", "ጠጣ", "ወተት", "ዳይፐር", "ሸና", "በላ", "ታጠበ", "ቀየር"];
const AM_NOT = ["በላብ", "በላይ", "ጠባሳ", "ጠባብ"]; // in a sweat, more than, a scar, narrow
const AM = words(`ህፃኑ ህፃኗ ልጁ ልጅቷ ሰዓት ጡት ሙዝ`);

function arabicForms(w: string): string[] {
  const forms = new Set<string>([w.replace(/\p{M}/gu, "").replace(/[إآ]/g, "ا")]);
  for (const f of [...forms]) for (const p of AR_PREFIX) if (f.startsWith(p) && f.length > p.length + 1) forms.add(f.slice(p.length));
  for (const f of [...forms]) if (f.startsWith("ال") && f.length > 3) forms.add(f.slice(2));
  for (const f of [...forms]) for (const s of AR_SUFFIX) if (f.endsWith(s) && f.length > s.length + 1) forms.add(f.slice(0, -s.length));
  return [...forms].flatMap((f) => [f, f.replace(/^أ/, "ا")]);
}

/** Is this one word (lower case, straight apostrophes) a log word in any of the languages? */
export function logWord(w: string): boolean {
  if (EN.has(w) || TL.has(w) || RU.has(w) || SW.has(w) || AM.has(w)) return true;
  if (/^\p{Script=Cyrillic}+$/u.test(w)) return RU_STEMS.some((s) => w.startsWith(s)) && !RU_NOT.some((s) => w.startsWith(s));
  if (/^[\p{Script=Arabic}\p{M}]+$/u.test(w)) return arabicForms(w).some((f) => AR.has(f));
  if (/^\p{Script=Ethiopic}+$/u.test(w)) return AM_STEMS.some((s) => w.startsWith(s)) && !AM_NOT.some((s) => w.startsWith(s));
  return SW_VERB.test(w);
}

/**
 * Something taken in, and a nappy, a poo, a pee or a bath in the same line: "she ate poo",
 * "drank the bath water", "اكلت من البامبرز". Not a plain log, whatever else it says.
 */
const TAKEN = /(?:^|[^\p{L}])(?:ate|eat|eats|eating|drank|drink|drinks|drinking|drunk|kain|kumain|kinain|поел\p{L}*|съел\p{L}*|ела?|выпил\p{L}*|(?:[وف])?(?:ا|أ)كل\p{L}*|(?:[وف])?شرب\p{L}*|\p{L}*(?:kula|nywa)|በላ\p{L}*|ጠጣ\p{L}*)(?!\p{L})/iu;
const WASTE = /(?:^|[^\p{L}])(?:diapers?|napp(?:y|ies)|pampers|poo\p{L}*|pee\p{L}*|bath\p{L}*|tae|lampin|ihi|ligo|подгуз\p{L}*|памперс\p{L}*|\p{L}*какал\p{L}*|пописал\p{L}*|купал\p{L}*|(?:[وفب]|من)?(?:ال)?(?:براز|بول|حفاض|بامبرز|حمام)\p{L}*|nepi|\p{L}*kojoa|ዳይፐር\p{L}*|ሽንት|ሸና\p{L}*)(?!\p{L})/iu;

/** The unit after (or, in Swahili, before) a number, and the range a plain log keeps to. */
const UNITS: [RegExp, number, number][] = [
  [/^(?:ml|мл|مل|ملل|ሚሊ)$/iu, 20, 400],
  [/^oz$/i, 1, 14],
  [/^(?:g|г|غ|غرام|gr|grams?)$/iu, 10, 500],
  [/^(?:kg|кг|كغ|كيلو|kilos?)$/iu, 2, 30],
  [/^(?:cm|см|سم)$/iu, 40, 130],
  [/^(?:mins?|minutes?|мин|минут\p{L}*|دقيقة|دقائق|دقايق|dakika|ደቂቃ)$/iu, 3, 240],
  [/^(?:h|hrs?|hours?|час\p{L}*|ساعة|ساعات|ሰዓት)$/iu, 0.25, 12],
];
/** A count is a tally of the day, not one thing to log: "pee 1 times", "poo 12x", "mara 5". */
const COUNT = /^(?:x|times?|раз\p{L}*|beses|mara|مرة|مرات|ጊዜ)$/iu;
/** Words a clock time follows: "at 7", "الساعة ٢", "saa 2", "в 6", "alas 3". */
const CLOCK_BEFORE = /(?:^|[^\p{L}])(?:at|around|by|until|till|الساعة|الساعه|saa|в|alas|@)\s*$/iu;
const NUMBER = /(\d+(?:[.,]\d+)?)(?::(\d{2}))?\s*(am|pm|[\p{L}]+)?/giu;

/**
 * Read every number in the line: a clock time or an amount in its range is taken out, anything
 * else (a bare number, a count, a sleep of more than 12 hours, a 5 ml feed) makes the line not a
 * plain log, and so does more than one weight ("3.1kg, was 3.4kg"). Returns the line without its
 * numbers, or null.
 */
function readNumbers(line: string): string | null {
  let out = "";
  let at = 0;
  let weights = 0;
  for (const m of line.matchAll(NUMBER)) {
    const [whole, num, mins, word] = m;
    const i = m.index ?? 0;
    // A number glued to letters before it ("3am" is fine, "a2" is not a number to read).
    if (i > 0 && /\p{L}/u.test(line[i - 1])) continue;
    const n = Number(num.replace(",", "."));
    const before = line.slice(0, i);
    const prevWord = /([\p{L}]+)\s*$/u.exec(before)?.[1] ?? "";
    const unit = word ? UNITS.find(([re]) => re.test(word)) : undefined;
    const unitBefore = !unit && prevWord ? UNITS.find(([re]) => re.test(prevWord)) : undefined;
    let used = whole;
    if (word && COUNT.test(word)) return null;
    if (mins !== undefined || (word && /^(?:am|pm)$/i.test(word))) {
      if (n > 24 || (word && n > 12)) return null; // a clock time
      if (word && !/^(?:am|pm)$/i.test(word)) used = whole.slice(0, whole.length - word.length);
    } else if (unit) {
      if (n < unit[1] || n > unit[2]) return null;
      if (unit === UNITS[3]) weights++;
    } else if (unitBefore) {
      if (n < unitBefore[1] || n > unitBefore[2]) return null;
      used = whole.slice(0, whole.length - (word?.length ?? 0));
    } else if (CLOCK_BEFORE.test(before)) {
      // Swahili and Tagalog count the clock 1 to 12 ("saa 2" is 8 in the morning); "saa 16" is hours.
      if (n > (/^(?:saa|alas)$/i.test(prevWord) ? 12 : 24) || !Number.isInteger(n)) return null;
      used = whole.slice(0, whole.length - (word?.length ?? 0));
    } else {
      return null; // a bare number: a temperature, a count, a dose
    }
    out += line.slice(at, i) + " ";
    at = i + used.length;
  }
  if (weights > 1) return null;
  return out + line.slice(at);
}

/** Words that end a question in each language: "she slept at 2pm right", "نامت صح", "спит, да". */
const TAG_ENDS = new Set(["right", "or", "then", "صح", "صحيح", "ولا", "да", "diba", "noh", "ba"]);
/** Words between a word and itself that say "keeps doing it": "tae nang tae", "спит и спит". */
const REPEAT_JOINS = new Set(["nang", "ng", "and", "и", "و", "na"]);

/**
 * Is every word of the line a log word or a child's name? `line` has ASCII digits already.
 * "Tummy time" is one word here, "woke up" one too; "time" and "up" alone are not log words.
 */
export function onlyLogWords(line: string, names: readonly string[] = []): boolean {
  // A face or a sign says how it went ("fed 120ml 😟"); none of a log's own words do that.
  if (/[\p{Extended_Pictographic}\p{So}]/u.test(line)) return false;
  if (/\b(?:gave|give|gives|giving)\s+up\b/i.test(line) || (TAKEN.test(line) && WASTE.test(line))) return false;
  // "Ago" is for minutes: "fell asleep 20 minutes ago", not "had milk 8 hours ago" (a gap).
  if (/\bago\b/i.test(line) && /\d\s*(?:h|hrs?|hours?|days?)\b/i.test(line)) return false;
  // More than two clock times is a run of something ("pooped at 9am 10am 11am 12pm").
  if ((line.match(/\d\s*(?:am|pm)\b|\d:\d\d/gi) ?? []).length > 2) return false;
  const lower = line
    .toLowerCase()
    .replace(/\btummy\s+time\b/g, "tummytime")
    .replace(/\b(woke|wake|wakes|waking|woken)\s+up\b/g, "$1");
  const rest = readNumbers(lower);
  if (rest === null) return false;
  const own = new Set(names.flatMap((n) => n.toLowerCase().split(/\s+/)).filter(Boolean));
  const ws = rest
    .split(/[^\p{L}\p{M}']+/u)
    .map((w) => w.replace(/^'+|'+$/g, "").replace(/'s$/, ""))
    .filter(Boolean);
  if (ws.length === 0 || TAG_ENDS.has(ws[ws.length - 1])) return false;
  // The same word twice with "and", "nang", "и" between says "keeps doing it" ("gising siya nang
  // gising", "نامت ونامت"); a word right after itself does too ("amelala amelala").
  const key = (w: string) => w.replace(/^و(?=\p{Script=Arabic}{2})/u, "");
  for (let i = 1; i < ws.length; i++) {
    if (key(ws[i]) === key(ws[i - 1]) && !own.has(ws[i])) return false;
    if (ws[i].startsWith("و") && key(ws[i]) !== ws[i] && ws.slice(0, i).some((w) => key(w) === key(ws[i]))) return false;
    for (let j = i - 2; j >= Math.max(0, i - 4); j--) {
      if (key(ws[j]) === key(ws[i]) && ws.slice(j + 1, i).some((w) => REPEAT_JOINS.has(w))) return false;
    }
  }
  return ws.every((w) => own.has(w) || logWord(w));
}
