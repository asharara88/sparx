/**
 * The download of a home's photos: how many go in one zip, and what each file is called.
 * Pure: no imports.
 */

/** One zip holds this many photos: at about 300 KB each it downloads well inside the server's time limit. */
export const EXPORT_PART = 300;

export interface ExportPhoto {
  id: string;
  path: string;
  added_at: string;
  occurred_at: string;
  type: string | null;
  child: string | null;
  by_name: string | null;
}

export function exportParts(count: number): number {
  return Math.max(1, Math.ceil(count / EXPORT_PART));
}

/** "2026-12-09 14.05 feed Lana.jpg": the entry's day and time in the home's timezone, what it was, whose. */
export function exportName(p: Pick<ExportPhoto, "occurred_at" | "type" | "child">, timezone: string): string {
  let stamp: string;
  try {
    const f = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(p.occurred_at));
    const g = (t: string) => f.find((x) => x.type === t)?.value ?? "00";
    stamp = `${g("year")}-${g("month")}-${g("day")} ${g("hour")}.${g("minute")}`;
  } catch {
    stamp = p.occurred_at.slice(0, 16).replace("T", " ").replace(":", ".");
  }
  return [stamp, p.type, p.child].filter(Boolean).join(" ") + ".jpg";
}
