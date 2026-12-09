/**
 * A helper card in words: the line on the card (cardTitle) and what is read aloud before the
 * member confirms (cardSpoken). Pure, so the server and the tests can call it; the Ask screen
 * (components/Assistant.tsx) draws with it.
 *
 * `kids` is how many children the home has. With one, every line is as it has always been.
 * With two or more, every card about a child names the child, on the card and aloud, so a tap
 * never saves for the wrong twin. The name comes from the card itself (subject_name), never from
 * the screen. A card saved in an older chat without a field it would use still reads.
 */
import type { AssistantProposal } from "../types.ts";
import { fmtTime, toLocalInput } from "../time.ts";
import { dayWord } from "../typed-time.ts";
import { spokenWhen, t, type Lang } from "../i18n.ts";

export interface CardWords {
  tz: string;
  /** The children in the home; the child's name is added from two. */
  kids: number;
  lang?: Lang;
  now?: Date;
}

const amount = ([k, v]: [string, unknown]) => (k === "amount_ml" ? `${v} ml` : k === "amount_g" ? `${v} g` : k === "duration_min" ? `${v} min` : String(v));
const filled = ([, v]: [string, unknown]) => v !== null && v !== "" && v !== undefined;

/** The child a card is about, by name, when the home has two or more children and the card says. */
export function cardChild(p: AssistantProposal, kids: number): string | null {
  if (kids < 2) return null;
  const name = p.care_entry?.subject_name ?? p.end_timer?.subject_name ?? p.medicine_dose?.subject_name ?? p.vaccines?.subject_name ?? p.entry_change?.subject_name ?? p.entry_delete?.subject_name ?? null;
  return typeof name === "string" && name.trim() ? name.trim() : null;
}

/** A card's line as people read it: "🍼 Feed · Bottle, 120 ml · today 14:00", never "2026-11-09 14:00". */
export function cardTitle(p: AssistantProposal, o: CardWords): string {
  const { tz } = o;
  const icon = p.summary.match(/^\p{Extended_Pictographic}️?/u)?.[0] ?? "";
  const nowLocal = toLocalInput((o.now ?? new Date()).toISOString(), tz);
  const when = (iso: string) => dayWord(toLocalInput(iso, tz), nowLocal);
  const who = cardChild(p, o.kids);
  if (p.kind === "care_entry" && p.care_entry) {
    const c = p.care_entry;
    const details = Object.entries(c.payload).filter(filled).map(amount).join(", ");
    const span = c.ended_at ? `${when(c.occurred_at)} to ${fmtTime(c.ended_at, tz)}` : when(c.occurred_at);
    return [`${icon} ${c.type_label}`.trim(), who, details, span].filter(Boolean).join(" · ");
  }
  if (p.kind === "medicine_dose" && p.medicine_dose) {
    const c = p.medicine_dose;
    return [`${icon || "💊"} ${c.name}`, who, c.dose, when(c.given_at), c.early ? "earlier than the usual gap" : ""].filter(Boolean).join(" · ");
  }
  if (p.kind === "milk_add" && p.milk_add) {
    const c = p.milk_add;
    return `${icon} Put away · ${c.amount_ml} ml · ${c.location} · pumped ${when(c.pumped_at)}`.trim();
  }
  if (p.kind === "milk_move" && p.milk_move) {
    const c = p.milk_move;
    const verb = { fridge: "Thaw", warmed: "Warmed", used: "Used", binned: "Bin" }[c.action];
    return `${icon} ${verb} · ${c.amount_ml} ml · ${c.location} · pumped ${when(c.pumped_at)}`.trim();
  }
  // The hand-over card's line already names the child ("👐 Wafa has Maya · from 14:00").
  if (p.kind === "custody" && p.custody) return p.summary;
  // The day of a saved entry, without the clock (its times are in the before and after).
  const dayOf = (iso: string) => when(iso).replace(/\s\d{2}:\d{2}$/, "");
  const named = who ? ` · ${who}` : "";
  if (p.kind === "entry_change" && p.entry_change) {
    const c = p.entry_change;
    return `${icon || "✏️"} ${c.type_label}${named}, ${dayOf(c.occurred_at)} · ${c.after} (was ${c.before})`;
  }
  if (p.kind === "entry_delete" && p.entry_delete) {
    const c = p.entry_delete;
    return `${icon || "🗑️"} Delete · ${c.type_label}${named}, ${dayOf(c.occurred_at)} · ${c.what}`;
  }
  if (p.kind === "vaccines" && p.vaccines) {
    const c = p.vaccines;
    // A day, not a time: dayWord on the day's noon, without the clock.
    const day = dayWord(`${c.given_on}T12:00`, nowLocal).replace(/\s\d{2}:\d{2}$/, "");
    return [`${icon || "💉"} ${c.visit}`, who, c.items.map((v) => v.vaccine.replace(/\s*\(.*\)$/, "")).join(", "), `given ${day}`].filter(Boolean).join(" · ");
  }
  if (p.kind === "end_timer" && p.end_timer) {
    const e = p.end_timer;
    // Only a sleep ends in "woke up"; a breastfeed or a night wake keeps its own name.
    return e.type_id.endsWith(".sleep")
      ? `${icon || "☀️"} Woke up${named} · ${when(e.ended_at)} (asleep since ${fmtTime(e.since, tz)})`
      : `${icon} ${e.type_label} ended${named} · ${when(e.ended_at)} (since ${fmtTime(e.since, tz)})`.trim();
  }
  return p.summary;
}

/** What a card is, in words: the exact thing a tap would write, so a voice user hears it before confirming. */
export function cardSpoken(p: AssistantProposal, o: CardWords): string {
  const { tz, lang } = o;
  const now = o.now ?? new Date();
  const who = cardChild(p, o.kids);
  if (p.kind === "care_entry" && p.care_entry) {
    const c = p.care_entry;
    const details = Object.entries(c.payload).filter(filled).map(amount).join(", ");
    return `${c.type_label}${details ? `, ${details}` : ""}, ${c.subject_name}, ${spokenWhen(c.occurred_at, tz, lang, now)}${c.ended_at ? ` ${t(lang, "to")} ${spokenWhen(c.ended_at, tz, lang, now)}` : ""}.`;
  }
  if (p.kind === "end_timer" && p.end_timer) {
    const c = p.end_timer;
    return `${c.type_label} ${c.subject_name}, ${spokenWhen(c.since, tz, lang, now)} ${t(lang, "to")} ${spokenWhen(c.ended_at, tz, lang, now)}.`;
  }
  if (p.kind === "medicine_dose" && p.medicine_dose) {
    const c = p.medicine_dose;
    return `${c.name}${c.dose ? `, ${c.dose}` : ""}, ${c.subject_name}, ${spokenWhen(c.given_at, tz, lang, now)}${c.early ? ", earlier than the usual gap" : ""}.`;
  }
  if (p.kind === "milk_add" && p.milk_add) return `${p.milk_add.amount_ml} ml, ${p.milk_add.location}, ${spokenWhen(p.milk_add.pumped_at, tz, lang, now)}.`;
  if (p.kind === "milk_move" && p.milk_move) {
    const c = p.milk_move;
    const verb = { fridge: "Thaw", warmed: "Warmed", used: "Used", binned: "Bin" }[c.action];
    return `${verb}: ${c.amount_ml} ml, ${c.location}, pumped ${spokenWhen(c.pumped_at, tz, lang, now)}.`;
  }
  if (p.kind === "vaccines" && p.vaccines) {
    const c = p.vaccines;
    const day = dayWord(`${c.given_on}T12:00`, toLocalInput(now.toISOString(), tz)).replace(/\s\d{2}:\d{2}$/, "");
    return `${c.visit}${who ? `, ${who}` : ""}: ${c.items.map((v) => v.vaccine.replace(/\s*\(.*\)$/, "")).join(", ")}, given ${day}.`;
  }
  const said = p.summary.replace(/[\p{Extended_Pictographic}️]/gu, "").replace(/\s+·\s+/g, ", ").trim();
  // A change or a delete reads its summary, which does not name the child: with two, it does.
  return who && (p.kind === "entry_change" || p.kind === "entry_delete") ? `${said.replace(/[.\s]+$/, "")}, ${who}.` : said;
}
