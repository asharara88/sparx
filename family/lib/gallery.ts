/**
 * The child's photos, sorted for the gallery (migration 7240, `photos_gallery`). Pure, so the unit
 * tests hold it: no "@/" imports.
 *
 * Two ways in, as the brief asks ("every swim", "month 4"): by month of her life (Story's count:
 * month 1 is the first month), or by kind of entry, Firsts first. Hearts are a parent's shortlist.
 */
import { addDaysYmd, addMonths, currentMonth } from "./story.ts";
import { ymdInZone } from "./time.ts";

export interface GalleryPhoto {
  id: string;
  path: string;
  thumb?: string;
  /** The entry's time; a past photo's own. */
  at: string;
  /** The entry's kind ("lana.feed"); none for a past photo kept on the child. */
  type?: string;
  /** The kind's name ("Feed"). */
  label?: string;
  entry?: string;
  /** A first's own words ("First swim"). */
  what?: string;
  first?: boolean;
  heart?: boolean;
  by_name?: string;
}

export interface GalleryGroup {
  /** For the address: "m4", "2027-03", "firsts", "lana.swim", "other". */
  key: string;
  title: string;
  /** The muted second line: the month's dates, or nothing. */
  hint?: string;
  /** Newest first. */
  items: GalleryPhoto[];
}

export type GalleryBy = "month" | "kind";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "12 Mar" */
function short(ymd: string): string {
  const [, m, d] = ymd.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** Where one photo falls by month: her month of life with a birth date, else the calendar month. */
export function monthOf(p: GalleryPhoto, birthDate: string | null, tz: string): { key: string; title: string; hint?: string; order: number } {
  const day = ymdInZone(new Date(p.at), tz);
  if (birthDate) {
    const birth = birthDate.slice(0, 10);
    if (day < birth) return { key: "m0", title: "Before birth", order: 0 };
    const n = currentMonth(birth, day);
    const from = addMonths(birth, n - 1);
    const to = addDaysYmd(addMonths(birth, n), -1);
    return { key: `m${n}`, title: `Month ${n}`, hint: `${short(from)} to ${short(to)}`, order: n };
  }
  const [y, m] = day.split("-").map(Number);
  return { key: `${y}-${String(m).padStart(2, "0")}`, title: `${MONTHS_LONG[m - 1]} ${y}`, order: y * 12 + m };
}

/** One group per month that has photos, the latest month first. */
export function byMonth(photos: readonly GalleryPhoto[], birthDate: string | null, tz: string): GalleryGroup[] {
  const groups = new Map<string, GalleryGroup & { order: number }>();
  for (const p of newestFirst(photos)) {
    const m = monthOf(p, birthDate, tz);
    const g = groups.get(m.key) ?? { key: m.key, title: m.title, hint: m.hint, items: [], order: m.order };
    g.items.push(p);
    groups.set(m.key, g);
  }
  return [...groups.values()].sort((a, b) => b.order - a.order).map(({ order: _order, ...g }) => g);
}

/** Firsts, then each kind by how many photos it has, then the photos kept on the child alone. */
export function byKind(photos: readonly GalleryPhoto[]): GalleryGroup[] {
  const firsts: GalleryPhoto[] = [];
  const other: GalleryPhoto[] = [];
  const kinds = new Map<string, GalleryGroup>();
  for (const p of newestFirst(photos)) {
    if (p.first) firsts.push(p);
    else if (!p.type) other.push(p);
    else {
      const g = kinds.get(p.type) ?? { key: p.type, title: p.label || "Photos", items: [] };
      g.items.push(p);
      kinds.set(p.type, g);
    }
  }
  const out: GalleryGroup[] = [];
  if (firsts.length) out.push({ key: "firsts", title: "Firsts", items: firsts });
  out.push(...[...kinds.values()].sort((a, b) => b.items.length - a.items.length || a.title.localeCompare(b.title)));
  if (other.length) out.push({ key: "other", title: "Other photos", items: other });
  return out;
}

export function hearted(photos: readonly GalleryPhoto[]): GalleryPhoto[] {
  return newestFirst(photos).filter((p) => p.heart);
}

/** The group an address names, or null. */
export function findGroup(photos: readonly GalleryPhoto[], by: GalleryBy, key: string, birthDate: string | null, tz: string): GalleryGroup | null {
  const groups = by === "month" ? byMonth(photos, birthDate, tz) : byKind(photos);
  return groups.find((g) => g.key === key) ?? null;
}

/** What a photo is, in a few words: "First swim", "Bath", "Photo". */
export function photoWhat(p: GalleryPhoto): string {
  if (p.first) return p.what || "A first";
  return p.label || "Photo";
}

function newestFirst(photos: readonly GalleryPhoto[]): GalleryPhoto[] {
  return [...photos].filter((p) => Number.isFinite(Date.parse(p.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id));
}
