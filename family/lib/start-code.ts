/**
 * Start codes (migration 7101). A new home needs one, made by an admin of the first home and
 * sent by hand as a link, /start/XXXX-XXXX-XXXX. Opening the link keeps the code in a cookie
 * for a day and lands on the screen that starts a home, with the code filled in. The database
 * tidies the code the same way (upper case, letters and digits only) and checks it; nothing here
 * decides whether a code is good. No imports: the node test runner loads this file.
 */
export const START_COOKIE = "elnunu_start";
export const START_COOKIE_MAX_AGE = 60 * 60 * 24;

/** Upper case, letters and digits only: what was typed or pasted, as the database reads it. */
export function tidyCode(v: string | null | undefined): string {
  return (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Twelve letters and digits once tidied: the shape of a code, not proof it is good. */
export function isCode(v: string | null | undefined): boolean {
  return tidyCode(v).length === 12;
}

/** XXXX-XXXX-XXXX, or what was given when it is not the shape of a code. */
export function showCode(v: string | null | undefined): string {
  const t = tidyCode(v);
  return t.length === 12 ? `${t.slice(0, 4)}-${t.slice(4, 8)}-${t.slice(8)}` : (v ?? "").trim();
}

export function startPath(code: string): string {
  return `/start/${showCode(code)}`;
}

/** The code kept by the link's cookie, shown with dashes; null when the cookie holds no code. */
export function codeFromCookie(v: string | null | undefined): string | null {
  return isCode(v) ? showCode(v) : null;
}

/**
 * Where a sign-in lands when the device holds a start code: the screen that starts a home, so
 * someone already in a home who opened the link signed out reaches the filled-in form, not her
 * own home. Only replaces the default "/": an invite link the device was on (lib/join.ts) or any
 * other destination wins.
 */
export function afterStart(next: string, startCookie: string | null | undefined): string {
  return next === "/" && codeFromCookie(startCookie) ? "/me/homes/new" : next;
}

export interface StartCodeRow {
  id: string;
  note: string | null;
  made_by: string | null;
  made_at: string;
  expires_at: string;
  used_at: string | null;
  state: "open" | "used" | "cancelled" | "expired";
}

/** "9 Dec": day and short month in the home's zone, from the parts (Node and phones differ on punctuation). */
function dayMonth(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: tz })
    .formatToParts(new Date(iso))
    .filter((p) => p.type === "day" || p.type === "month")
    .map((p) => p.value)
    .join(" ");
}

/** One line of the Start codes list: who it is for, then where it stands. */
export function codeLine(c: StartCodeRow, tz: string): string {
  const who = c.note?.trim() || "No name";
  if (c.state === "open") return `${who} · until ${dayMonth(c.expires_at, tz)}`;
  if (c.state === "used") return `${who} · used ${dayMonth(c.used_at ?? c.made_at, tz)}`;
  if (c.state === "cancelled") return `${who} · cancelled`;
  return `${who} · ran out ${dayMonth(c.expires_at, tz)}`;
}
