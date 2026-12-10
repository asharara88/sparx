import type { EntryRow } from "@/lib/types";
import { normsForAge } from "./norms.ts";
import { feedStarts } from "./feeds.ts";
import { nextFeedAt } from "./forecast.ts";
import { ageOutlook, growthSpurt } from "./child-insights.ts";
import { cap, possessive, pronouns } from "./names.ts";
import { hhmmIn } from "./night.ts";
import { ageInDays, feedGapFor, feedLateMin, isToddler, stageOf } from "./stage.ts";

/**
 * The child's guide: the last 24 hours against what is usual for their age, as
 * short tips. Totals are only judged once the log covers most of the day, so a
 * quiet log does not look like a sick baby. Ranges come from lib/norms (NHS, AAP,
 * National Sleep Foundation); wake windows and feed gaps from lib/stage. From 12
 * months the guide is silent: there is no usual number of feeds or diapers to hold a
 * toddler's day against, and a low count may only mean it was not logged.
 */
export type Tip = {
  level: "red" | "yellow" | "info";
  title: string;
  body: string;
  topic: "nappies" | "poo" | "feeds" | "sleep" | "fever";
  /** The feed-gap tip ("Last feed 4 h ago"): with "Feed due now" on Home it is one fact, said once (Home A, 6 December). */
  gap?: true;
};
export type GuideOptions = {
  timezone?: string;
  feedGapMin?: number;
  /** The child's name for the tips ("Lana needs more sleep"); "the baby" when not given. */
  name?: string;
  /** The child's recorded sex, for pronouns; they/them when not given. */
  sex?: string | null;
};

const H = 3_600_000;
const mins = (ms: number) => Math.round(ms / 60_000);
export const hm = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`);

export function tipsFor(entries: EntryRow[], birthDate: string | null, now = Date.now(), opts: GuideOptions = {}): Tip[] {
  const days = ageInDays(birthDate, now, opts.timezone ?? "UTC") ?? 120;
  if (isToddler(days)) return [];
  const name = opts.name?.trim() || "the baby";
  const pr = pronouns(opts.sex);
  const norms = normsForAge(days);
  // A baby's rows always carry a usual number.
  const n = { wet: norms.wet!, feeds: norms.feeds!, sleepMin: norms.sleepMin };
  const stage = stageOf(days);
  const [wakeLo, wakeHi] = stage.awake;
  const gapMin = feedGapFor(stage, opts.feedGapMin);
  const [lateYellow, lateRed] = feedLateMin(stage);
  const t = (e: EntryRow) => Date.parse(e.occurred_at);
  const sorted = [...entries].sort((a, b) => t(b) - t(a));
  const day = sorted.filter((e) => now - t(e) <= 24 * H);
  if (!day.length) return [{ level: "yellow", title: "Nothing logged in 24 hours", body: "Was anything missed? Log feeds, diapers and sleep so the guide can help.", topic: "feeds" }];
  const tips: Tip[] = [];
  const covered = (now - Math.min(...day.map(t))) / H >= 18;
  // The counts are the last 24 hours, not the day since midnight: the title says from when, so a
  // count that looks low ("3 wet") is not read as today's (10 December 2026).
  const since = `since ${hhmmIn(now - 24 * H, opts.timezone ?? "UTC")} yesterday`;

  // Diapers
  const nappies = day.filter((e) => e.type_id === "lana.diaper");
  const wet = nappies.filter((e) => e.payload.kind !== "Dirty").length;
  const lastNappy = sorted.find((e) => e.type_id === "lana.diaper");
  if (covered && wet <= Math.max(1, n.wet.low - 3)) tips.push({ level: "red", title: `Only ${wet} wet diaper${wet === 1 ? "" : "s"} ${since}`, body: `Were any changes missed? Babies this age usually have ${n.wet.low} or more wet diapers a day. If that is right, offer more milk. Call the doctor if ${name} seems drowsy, has a dry mouth or dark wee.`, topic: "nappies" });
  else if (covered && wet < n.wet.low) tips.push({ level: "yellow", title: `${wet} wet diapers ${since}`, body: `A bit under the usual ${n.wet.low} or more. Check whether any were missed, and offer feeds a little more often today.`, topic: "nappies" });
  if (lastNappy && now - t(lastNappy) > 5 * H) tips.push({ level: "yellow", title: `No diaper for ${hm(mins(now - t(lastNappy)))}`, body: `Time to check ${pr.their} diaper. Was a change missed?`, topic: "nappies" });
  const lastDirty = sorted.find((e) => e.type_id === "lana.diaper" && (e.payload.kind === "Dirty" || e.payload.kind === "Both"));
  if (lastDirty && now - t(lastDirty) > 4 * 24 * H) tips.push({ level: "yellow", title: "No dirty diaper for 4 or more days", body: `Can be normal for a breastfed baby over 6 weeks who feeds well and is comfortable. Call the doctor if ${possessive(name)} tummy is hard or swollen, or there is pain or vomiting.`, topic: "poo" });

  // Feeds
  // Entries within 30 minutes of each other are one feed (lib/feeds.ts).
  const feedStart = feedStarts(entries.filter((e) => e.type_id === "lana.feed"));
  const feeds = day.filter((e) => feedStart.has(e));
  const lastFeed = sorted.find((e) => e.type_id === "lana.feed");
  if (covered && feeds.length < n.feeds.low) tips.push({ level: feeds.length <= n.feeds.low - 2 ? "red" : "yellow", title: `${feeds.length} feed${feeds.length === 1 ? "" : "s"} ${since}`, body: `Usual at this age: ${n.feeds.low} to ${n.feeds.high} feeds. Were any feeds missed in the log?`, topic: "feeds" });
  if (lastFeed && now - t(lastFeed) > lateYellow * 60_000) tips.push({ level: now - t(lastFeed) > lateRed * 60_000 ? "red" : "yellow", title: `Last feed ${hm(mins(now - t(lastFeed)))} ago`, body: "Longer than usual between feeds. Offer a feed, or log one if it was missed.", topic: "feeds", gap: true });
  else {
    // Likely hungry soon: from how much the child took last time, not a fixed clock.
    const nf = nextFeedAt(sorted, { gapMin });
    if (nf) {
      const m = mins(nf.at - now);
      if (m <= 0 && m > -60) tips.push({ level: "info", title: "Likely hungry now", body: "Look for rooting, hands to the mouth or fussing. Offer a feed.", topic: "feeds" });
      else if (m > 0 && m <= 30) tips.push({ level: "info", title: `Likely hungry in about ${m} min`, body: nf.fullness < 0.75 ? "The last feed was a small one, so this comes sooner." : `From ${possessive(name)} usual gap between feeds.`, topic: "feeds" });
    }
  }
  const dayOf = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: opts.timezone ?? "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  const spurt = growthSpurt(entries, dayOf, now);
  if (spurt) {
    const phase = birthDate ? ageOutlook(days).now.find((w) => /spurt|sleep change|teething/i.test(w)) : null;
    tips.push({ level: "info", title: "Possible growth spurt", body: `${cap(name)} is feeding about ${spurt.recentPerDay} times a day, up from ${spurt.beforePerDay}.${phase ? ` At this age this fits: ${phase.toLowerCase()}.` : ""} This is common and usually lasts 2 to 3 days: feed on demand. Call the doctor if ${name} has fewer than 6 wet diapers a day or seems unwell.`, topic: "feeds" });
  }

  // Sleep
  const sleeps = sorted.filter((e) => e.type_id === "lana.sleep");
  const asleep = sleeps.find((e) => !e.ended_at);
  const last = sleeps.find((e) => e.ended_at);
  // A wake window only means something when sleep is being logged: a family that tracks
  // sleep elsewhere (a camera app) would otherwise read "Awake for 122 h". Past 12 hours
  // since the last logged sleep ended, the guide says nothing about wake windows.
  const lastEnd = last?.ended_at ? Date.parse(last.ended_at) : null;
  if (!asleep && last && lastEnd != null && now - lastEnd <= 12 * H) {
    const napMin = mins(lastEnd - t(last));
    const awakeMin = mins(now - lastEnd);
    if (napMin < 30 && awakeMin < 60) tips.push({ level: "yellow", title: `Short nap, only ${napMin} min`, body: `${cap(name)} needs more sleep. Try settling ${pr.them} again (dark room, white noise, rocking). ${cap(pr.they)} will be tired again within about ${hm(Math.max(15, wakeLo - awakeMin))}.`, topic: "sleep" });
    if (awakeMin > wakeHi) tips.push({ level: awakeMin > wakeHi + 45 ? "red" : "yellow", title: `Awake for ${hm(awakeMin)}`, body: `Babies this age usually manage ${hm(wakeLo)} to ${hm(wakeHi)} awake. Watch for yawning, rubbing eyes and fussing, and try a nap now.`, topic: "sleep" });
    else if (awakeMin > wakeLo && napMin >= 30) tips.push({ level: "info", title: "Nap time is coming", body: `${cap(name)} has been awake ${hm(awakeMin)}. The next nap is usually within ${hm(wakeHi - awakeMin)}.`, topic: "sleep" });
  }
  if (covered) {
    const sleptMin = sleeps.reduce((s, e) => {
      const a = Math.max(t(e), now - 24 * H);
      const b = e.ended_at ? Date.parse(e.ended_at) : now;
      return b > a ? s + (b - a) / 60_000 : s;
    }, 0);
    const h = sleptMin / 60;
    const lo = n.sleepMin.low / 60;
    if (h < lo - 1) tips.push({ level: h < lo - 3 ? "red" : "yellow", title: `${h.toFixed(1)} h sleep ${since}`, body: `Usual at this age: ${lo} to ${n.sleepMin.high / 60} h including naps. Was any sleep not logged? If not, aim for earlier naps and bedtime.`, topic: "sleep" });
  }
  const order = { red: 0, yellow: 1, info: 2 };
  return tips.sort((a, b) => order[a.level] - order[b.level]);
}

export type Topic = { id: Tip["topic"]; title: string; normal: string; call: string[]; emergency: string[]; src: string[] };
/** When to call the doctor: warning signs from NHS, AAP and NICE guidance, as written for a baby. */
const TOPICS: Topic[] = [
  {
    id: "nappies", title: "Wet diapers and dehydration",
    normal: "After the first week, 6 or more heavy wet diapers a day with pale, clear wee.",
    call: ["Fewer than 6 wet diapers in 24 hours, or very light ones", "Dark yellow or strong-smelling wee", "Dry mouth, lips or no tears when crying", "Feeding less than usual or refusing feeds"],
    emergency: ["No wet diaper for 12 hours or more", "Sunken soft spot on top of the head or sunken eyes", "Very sleepy, floppy or hard to wake", "Cold hands and feet with pale or blotchy skin"],
    src: ["NHS: Dehydration in children", "AAP (HealthyChildren.org): Signs of dehydration in infants"],
  },
  {
    id: "poo", title: "Poo",
    normal: "Breastfed babies over 6 weeks may poo several times a day or only once every few days. Soft yellow, green or brown is normal.",
    call: ["Hard, pellet-like poo or straining with pain", "No poo for 4 or more days and the baby seems uncomfortable", "Frequent watery poo, especially with fewer wet diapers"],
    emergency: ["Red blood, black poo (after the first days), or white or pale grey poo", "Swollen, hard tummy with vomiting", "Green (bile) vomit"],
    src: ["NHS: Constipation and diarrhoea in babies", "AAP: Infant constipation; stool colour warning signs"],
  },
  {
    id: "feeds", title: "Feeding",
    normal: "3 to 6 months: usually 6 to 8 feeds in 24 hours. Steady weight gain and enough wet diapers mean the baby is getting enough.",
    call: ["Feeding much less than usual for a day", "Not gaining weight, or dropping across growth chart lines", "Repeated forceful vomiting after feeds", "Coughing or choking during most feeds"],
    emergency: ["Refuses all feeds for several hours and seems unwell", "Breathing fast, grunting, or skin pulling in between the ribs", "Blue or grey lips"],
    src: ["NHS: Breastfeeding and bottle feeding guidance", "AAP: How much and how often to feed"],
  },
  {
    id: "sleep", title: "Sleep and being drowsy",
    normal: "4 to 12 months: 12 to 16 hours in 24 hours including naps. Short naps under 30 minutes are common and not a medical problem on their own.",
    call: ["Much sleepier than usual or hard to keep awake for feeds", "Crying a lot more than usual, or a cry that sounds different", "Snoring with pauses in breathing"],
    emergency: ["Cannot be woken, or floppy", "Pauses in breathing of 20 seconds or more, or turning blue", "A fit (seizure)"],
    src: ["AASM and AAP sleep duration consensus", "NHS: Safe sleep and serious illness signs"],
  },
  {
    id: "fever", title: "Fever and general illness",
    normal: "A normal temperature is about 36.5 to 37.5 °C.",
    call: ["3 to 6 months: temperature of 39 °C or higher", "Any fever lasting more than 2 days, or a rash", "The baby seems unwell and you are worried. Trust your instinct."],
    emergency: ["Under 3 months: any temperature of 38 °C or higher", "A rash that does not fade when you press a glass on it", "Stiff neck, bulging soft spot, or high-pitched cry"],
    src: ["NHS: Fever in children; NICE fever guideline NG143", "AAP: Fever and your baby"],
  },
];

/** Lines for a baby only: a toddler's page leaves them out. */
const BABY_ONLY = new Set(["Fewer than 6 wet diapers in 24 hours, or very light ones", "3 to 6 months: temperature of 39 °C or higher", "Under 3 months: any temperature of 38 °C or higher"]);
/** From 24 months the soft spot has closed and most children are out of diapers by day. */
const FROM_TWO: Record<string, string> = {
  "Sunken soft spot on top of the head or sunken eyes": "Sunken eyes",
  "Stiff neck, bulging soft spot, or high-pitched cry": "Stiff neck or high-pitched cry",
  "No wet diaper for 12 hours or more": "No wee for 12 hours or more",
};

/**
 * When to call the doctor, for the child's age in days (null: no birth date). For a baby
 * the text as written, with the first sentence of Feeding taken from the child's own row
 * of lib/norms when the birth date is known. From 12 months only by taking away: the
 * "normal" lines of diapers, poo, feeding and sleep go (an empty line is not drawn), the
 * lines for babies go, and "the baby" reads "your child"; from 24 months the soft spot and
 * the wet diaper go from the lines that name them. Nothing is added.
 */
export function topicsFor(ageDays: number | null): Topic[] {
  if (ageDays == null) return TOPICS;
  if (!isToddler(ageDays)) {
    const row = normsForAge(ageDays);
    const feeds = row.feeds!;
    const plus = feeds.note ? `, ${feeds.note.replace(/\.$/, "").toLowerCase()}` : "";
    const first = `${row.label}: usually ${feeds.low} to ${feeds.high} feeds in 24 hours${plus}.`;
    return TOPICS.map((t) => (t.id === "feeds" ? { ...t, normal: t.normal.replace(/^[^.]*\./, first) } : t));
  }
  const two = ageDays / 30.4375 >= 24;
  const words = (line: string) => {
    const said = line.replace(/^The baby\b/, "Your child").replace(/\bthe baby\b/g, "your child");
    return two ? (FROM_TWO[said] ?? said) : said;
  };
  return TOPICS.map((t) => ({
    ...t,
    normal: t.id === "fever" ? t.normal : "",
    call: t.call.filter((l) => !BABY_ONLY.has(l)).map(words),
    emergency: t.emergency.filter((l) => !BABY_ONLY.has(l)).map(words),
  }));
}
