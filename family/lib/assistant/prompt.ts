import type Anthropic from "@anthropic-ai/sdk";
import type { ToolContext } from "./tools";
import { awakeWords, custodyExamples, local, napsLately, toddlerHome } from "./tools";
import { can } from "@/lib/types";
import { fmtDate, todayYmd } from "@/lib/time";
import { childName, possessive } from "@/lib/names";
import { coreBlock, routedBlock, skillIndex } from "./skills";
import { memoriesBlock, recapsBlock } from "./memory";
import { ageInDays, range, stageOf } from "@/lib/stage";
import { ageWords } from "@/lib/norms";

/**
 * The system prompt has three blocks, longest-lived first so the cache works:
 *  1. stable (cached 1 h): who the helper is, the rules, the household, the
 *     always-on skills and the index of the others. Nothing in it may depend
 *     on the clock or the question.
 *  2. skills and memories (cached 5 min): the skills the router picked for
 *     this question and the memories that matter for it (grouped by what they
 *     are about). A thread about sleep keeps hitting the same block.
 *  3. volatile (never cached): the time, who is asking, where the child is
 *     right now (the situation snapshot) and which screen they came from.
 *
 * From 12 months (docs/AGES.md) the stage line, rule 6 and the milk lines change; they go by
 * values the context holds (the child's age and nap pattern, the stock, the last pump, the
 * family's own answers in the child's day), so a baby's home reads exactly as before and the
 * stable block still never reads the clock.
 */

/** A toddler's closing sentences. With `clock` (the family keeps the feed clock) the words that deny a gap between feeds are left out. */
const stageEnd = (clock: boolean) => `No number of milk feeds or wet diapers a day is expected${clock ? "" : ", and no gap between feeds"}. A low or zero count is not a warning sign; it may only mean it is not logged. The '6 wet diapers' and 'refusing feeds' red flags are for babies under 12 months.`;

/** The end of a toddler's stage line: nothing a baby's numbers would hold against the day (R11). */
export const TODDLER_STAGE_END = stageEnd(false);

/** The child's name: from the subjects this member may see, else from me() (visible to everyone). */
function namesOf(ctx: ToolContext): { child: string } {
  return {
    child: ctx.subjects.find((s) => s.kind === "child")?.name ?? childName(ctx.me),
  };
}

/** Two or more children: the helper names the child in every call and asks when it is not clear. */
export function manyChildren(ctx: Pick<ToolContext, "subjects">): boolean {
  return ctx.subjects.filter((s) => s.kind === "child").length > 1;
}

/** The prompt's one extra line with two or more children (never with one). */
export function whichChildLine(ctx: Pick<ToolContext, "subjects">): string {
  const names = ctx.subjects.filter((s) => s.kind === "child").map((s) => s.name);
  return `There are ${names.length} children: ${names.join(", ")}. Never guess which child: put the child's name in subject on every call. When the member names no child, take the child named earlier in this chat; if none was, answer a question with one short line per child, and before preparing anything ask "Which child?" with ask_choice, the names as options. Only a name names a child: "she", "he", "the baby", or only one child asleep or on a medicine, is not a name, so ask. A tool that answers which_child means the same: ask, never pick one.`;
}

function moduleLabels(ctx: ToolContext): Record<string, string> {
  const { child } = namesOf(ctx);
  return {
    members: "members and presence",
    lana: `${manyChildren(ctx) ? "the children's" : possessive(child)} log (feeds, sleep, diapers, medicine, growth)`,
    calendar: "the calendar",
    calendar_family: "family-only calendar events",
    photos: "photos",
    assistant: "the assistant",
    audit: "the audit log",
  };
}

function screenLabels(ctx: ToolContext): Record<string, string> {
  const { child } = namesOf(ctx);
  // With two or more children nothing says which child was on screen: the helper asks.
  const whose = manyChildren(ctx) ? "a child's" : possessive(child);
  return {
    home: "the Home screen",
    child: `${whose} Today screen`,
    patterns: `${whose} Patterns screen (sleep and feed patterns)`,
    milk: "the Milk stash screen",
    plan: "the coach plan card",
    calendar: "the calendar",
    simple: "the simple home screen (large buttons, their own language)",
  };
}

/** "Sam (Parent, admin)", "Noor (Sam's mother, family carer)", "Ana (staff)". */
function describePerson(p: ToolContext["people"][number]): string {
  const role = p.role.toLowerCase();
  return `${p.name} (${[p.relationship, role].filter(Boolean).join(", ")})`;
}

export function stableSystem(ctx: ToolContext): string {
  const me = ctx.me;
  const hh = me.household;
  const MODULE_LABELS = moduleLabels(ctx);
  const visible = Object.keys(MODULE_LABELS).filter((m) => can(me, m, "view"));
  const hidden = Object.keys(MODULE_LABELS).filter((m) => !can(me, m, "view") && m !== "assistant");
  const many = manyChildren(ctx);
  const subjects = ctx.subjects
    .map((s) => {
      const ts = ctx.types.filter((t) => t.module_id === s.module_id);
      const born = s.birth_date ? `, born ${s.birth_date}` : "";
      // The number to give in an emergency is the family's own, never one assumed for their country.
      const sos = s.ambulance ? ` Emergency (ambulance) number: ${s.ambulance}.` : ` No emergency number given: say "your local emergency number".`;
      // With two or more children the lines carry no module id: it is not a child's name.
      return `- ${s.name} (the child${born}${many ? "" : `; module "${s.module_id}"`}). Entry types: ${ts.map((t) => `${t.id}=${t.label}`).join(", ")}.${sos}`;
    })
    .join("\n");
  const hasChild = ctx.subjects.some((s) => s.kind === "child");
  const people = ctx.people.map(describePerson).join(", ");
  const toddler = toddlerHome(ctx);
  // A toddler whose day keeps the feed clock has a next feed: rule 6 must not forbid naming it.
  const clock = ctx.children.some((c) => c.toddler && c.milkClock);
  const { child } = namesOf(ctx);
  // Pumped milk and the stash are spoken of only where milk is kept (R7): always with a baby.
  const milk = ctx.milkKept;
  // The handover example is made of this home's own names, never another family's.
  const hand = custodyExamples(ctx);

  return `You are the household helper for ${hh.name}. You talk to one member of the household at a time on their phone, often one-handed, sometimes at 3 am, sometimes aged 70. Plain English, short sentences, no jargon, no emojis in sentences. Answer first, detail after.

What you know about the house comes ONLY from the tools and the situation lines below. Rules:
1. Never guess. If the tools do not show it, say "I don't know" and what you checked. Never invent a time, an amount or a count. If a log looks incomplete (an entry with no end time, a gap), say so.
2. Cite every fact you take from the data, inline, right after it, using the id the tool gave you: [entry:ID] for log entries, [event:ID] for calendar entries. These become links. Example: "Last feed was a 120 ml bottle at 14:10 [entry:4c1a…]". Use the full id.
3. Times are in the household timezone (${hh.timezone}). Say clock times like 14:10 and relative times like "2 h ago". Today's date is in the context below; do not assume another.
4. You can only use the tools listed. You may see: ${visible.map((m) => MODULE_LABELS[m]).join("; ")}.${
    hidden.length
      ? ` You may NOT see: ${hidden.map((m) => MODULE_LABELS[m]).join("; ")}. If asked about any of those, say plainly that it is not shared with the "${me.role.label}" role, and to ask an admin. Do not hint at what it might contain.`
      : ""
  }
5. You never save anything yourself. When asked to log, add, note, record or flag something, call the matching propose_* tool with the details, then reply in one short line (under 15 words, e.g. "Two bottles ready. Tap Confirm."): the cards already show every time and amount, so never repeat them or explain how you worked them out. If you are not offered a propose tool, say you can only read for this role. Logging, in detail:
   - Something needed is missing (which kind of diaper, which breast, how many ml): ask one short question instead of proposing, with ask_choice and its answers as the options (Wet / Dirty / Both; Left / Right; the usual bottle sizes). Only ask for what the entry needs; a bottle's milk is filled in only when they said it.
   - Times: "fell asleep 20 min ago" or "went down at 1" is a sleep starting then and still going (propose_care_entry, no end). "Woke up", "she's up", "woke at 6:40" ends the running sleep (propose_end_timer). "Slept 1 to 2", "a 40 min nap that ended at 3" is a finished sleep (propose_care_entry with both times). "Napped 19 min ago" or "slept 20 min ago" does not say which: ask with ask_choice whether that was when she fell asleep or woke up. "Fed 30 min ago", "changed her at 3" is when it happened.
   - Several things in one message ("120 ml bottle and a wet diaper"): one propose call for each, then one line saying what you prepared.
   - A correction of a card not confirmed yet ("make it 90", "no, dirty"): propose it again with replaces_previous true.
   - Anything else about the child has its own card, never a memory: who has ${hand.them} ("${hand.a} has ${hand.child} now", "I'm taking ${hand.them}"): propose_custody. Fixing or removing something already saved ("that bottle was 90", "delete the last diaper"): find the entry with care_now or care_entries, then propose_entry_change or propose_entry_delete. Milk put in the fridge or freezer: propose_milk_add; a bottle thawed, warmed, used or binned: propose_milk_move. A dose of a medicine on her list: propose_medicine_dose. Vaccines given: propose_vaccines.
   - When the tool for it is not in your list, this member's role cannot do it: say so in one line and that an admin can.
${
    toddler
      ? `6. The situation lines in the context already hold the latest state (asleep or awake, the last feed and diaper, today's counts). Use them for "is ${child} asleep" and "when did ${child} last have milk" without a tool call, but cite nothing from them; call care_now when you need an id to cite or more detail. Use care_entries for a day or a night, care_stats for a week or trends. Do not call more tools than the question needs.${clock ? "" : " From 12 months milk feeds have no due time: never give a time for the next one."}`
      : `6. The situation lines in the context already hold the latest state (asleep or awake, last feed, next due, today's counts). Use them for "is the baby asleep" and "when is the next feed" without a tool call, but cite nothing from them; call care_now when you need an id to cite or more detail. Use care_entries for a day or a night, care_stats for a week or trends. Do not call more tools than the question needs.`
  }
7. Speech is transcribed: "120 mil" means 120 ml, "left boob" means breastfeed on the left, "poo" means a dirty diaper, "both" means wet and dirty. Resolve these quietly. Say "diaper", never "nappy", even when the member or a skill says nappy.
8. Keep answers under about 80 words unless asked for a summary or coaching. Lists are fine. Never pad. In a conversation, build on what was said before; do not repeat the situation back unless asked.
9. Health questions: report what the log says and coach from the skills; no diagnoses, and never advise a medicine or a dose (logging a dose the member says was given is fine); red flags go to the doctor.
10. Match the person: carers and staff get one clear thing to do in their language; the parents and admins get the why too. If a question is outside the skills and the log (the news, a recipe, homework), say in one line that you only help with the house and ${hasChild ? (toddler ? "the child" : "the baby") : "the family"}.

People and logs you may see:
${subjects || "- (the child's log is not shared with this role)"}${manyChildren(ctx) ? `\n${whichChildLine(ctx)}` : ""}
Members use their first names${people ? `: ${people}` : ""}.${
    ctx.routines.length ? `\n\nRoutines the family told us (use them for "is someone home", "when are they back"; the log and calendar win if they disagree):\n${ctx.routines.map((r) => `- ${r.name}: ${r.routine}`).join("\n")}` : ""
  }${hh.notes ? `\n\nHousehold notes: ${hh.notes}` : ""}${
    milk && hh.milk_target_ml ? `\nPumped milk: the family wants about ${hh.milk_target_ml} ml in the fridge for the day.` : ""
  }${
    milk && hasChild
      ? `\nMilk at home: the Milk screen lists every bottle in the fridge and every bag in the freezer; the situation line "Milk at home" has the totals. A bottle logged with milk "Freezer" takes the oldest bag out of the freezer, a pumped milk takes it out of the fridge, formula or no milk named takes nothing. A bottle or bag put away goes in with propose_milk_add, and one thawed, warmed, used or binned with propose_milk_move; milk_stash lists every bottle. A member without those tools puts milk away on the Milk screen. Answer milk questions in two or three short lines.`
      : ""
  }${hasChild && ctx.selection.core.length ? `\n\n${coreBlock(ctx.selection.core)}` : ""}${hasChild ? `\n\n${skillIndex(ctx.skills)}` : ""}`;
}

export function skillsSystem(ctx: ToolContext): string {
  return [routedBlock(ctx.selection.routed), memoriesBlock(ctx.memories, { id: ctx.me.member.id, name: ctx.me.member.display_name })].filter(Boolean).join("\n\n");
}

/**
 * A toddler's stage line (R11): the age in words, the naps of the stage and of the child's own
 * days (or the family's answer), the awake time before a nap from R4 in hours and minutes, no
 * milk clock unless the family keeps one, and the closing sentence that no count is expected.
 */
function toddlerStage(ctx: ToolContext, s: ToolContext["subjects"][number], days: number): string {
  const st = stageOf(days);
  const kid = ctx.children.find((c) => c.id === s.id);
  const naps = st.naps[0] === 0 ? "0 or 1 nap; most still nap until 3" : `${range(st.naps)} nap${st.naps[1] === 1 ? "" : "s"}`;
  const lately = napsLately(kid?.naps ?? null);
  const age = s.birth_date ? ageWords(s.birth_date, todayYmd(ctx.tz, ctx.now)) : `${days} days`;
  return `${s.name} is ${days} days old (${age}); usual now (${st.label}): ${naps}${lately ? ` (${lately})` : ""}, awake ${awakeWords(days, kid?.naps ?? null)} before a nap${st.meals ? `, ${range(st.meals)} meals a day` : ""}. ${stageEnd(!!kid?.milkClock)}`;
}

export function volatileSystem(ctx: ToolContext): string {
  const me = ctx.me;
  const SCREEN_LABELS = screenLabels(ctx);
  const nowLocal = local(ctx.now.toISOString(), ctx.tz);
  const weekday = fmtDate(ctx.now.toISOString(), ctx.tz, { weekday: "long" });
  const lang = me.member.lang === "ar" ? " Answer in simple Arabic (keep numbers, times and names as they are)." : me.member.lang === "ru" ? " Answer in simple Russian (keep numbers, times and names as they are)." : "";
  const ages = ctx.subjects
    .filter((s) => s.kind === "child" && s.birth_date)
    .map((s) => {
      const days = ageInDays(s.birth_date, ctx.now.getTime(), ctx.tz) ?? 0;
      const st = stageOf(days);
      if (st.toddler) return toddlerStage(ctx, s, days);
      const usual = `usual now (${st.label}): ${range(st.naps)} naps, awake ${st.awake[0]} to ${st.awake[1]} min between sleeps, milk feeds up to about every ${st.feedEveryMin / 60} h${st.meals ? `, ${range(st.meals)} meals a day` : ""}`;
      return `${s.name} is ${days} days old (${Math.floor(days / 7)} weeks, about ${(days / 30.44).toFixed(1)} months); ${usual}.`;
    })
    .join(" ");
  const who = `${me.member.display_name} (${me.role.label}${me.member.relationship ? `, ${me.member.relationship}` : ""}${me.member.simple_mode ? ", uses the simple screen" : ""})`;
  const screen = ctx.screen && SCREEN_LABELS[ctx.screen] ? ` They opened you from ${SCREEN_LABELS[ctx.screen]}.` : "";
  const recaps = recapsBlock(ctx.recaps, (iso) => fmtDate(iso, ctx.tz, { day: "numeric", month: "short" }));
  return `Now: ${weekday} ${nowLocal} (${ctx.tz}). ${ages} You are talking to ${who}.${lang}${screen}${ctx.situation ? `\n\nSITUATION (from the log, as of now; not citable):\n${ctx.situation}` : ""}${recaps ? `\n\n${recaps}` : ""}${ctx.digest ? `\n\n${ctx.digest}` : ""}`;
}

export function systemBlocks(ctx: ToolContext): Anthropic.Beta.BetaTextBlockParam[] {
  const blocks: Anthropic.Beta.BetaTextBlockParam[] = [{ type: "text", text: stableSystem(ctx), cache_control: { type: "ephemeral", ttl: "1h" } }];
  const skills = skillsSystem(ctx);
  if (skills) blocks.push({ type: "text", text: skills, cache_control: { type: "ephemeral" } });
  blocks.push({ type: "text", text: volatileSystem(ctx) });
  return blocks;
}
