/**
 * The vaccine card, step 2 of 3: a page's reading becomes a proposal the family checks.
 *
 * Pure: no database, no model, no clock (today comes in). The model only transcribes the card
 * (`CardReading`); it never picks a schedule line. This file decides which line of the child's
 * book each card row is, and what about it needs a person's eye. Nothing it returns is ticked:
 * only `vaccine_card_confirm` saves, and only the lines a person ticks.
 *
 * Naming only. The alias list maps brand names to the book's kinds; no sentence here says
 * anything about timing, lateness or what a vaccine does (a unit test holds the words to that).
 */

/** The closed list of kinds the model may give. Every active line of the book has one (a test checks). */
export const CARD_KINDS = [
  "hexavalent", "pentavalent", "dtap_ipv", "dtap", "hib", "ipv", "opv", "hepb", "bcg", "pcv", "rota",
  "mmr", "varicella", "mmrv", "hepa", "menacwy", "menb", "flu", "hpv", "tdap", "other",
] as const;
export type CardKind = (typeof CARD_KINDS)[number];

/** One row of the card, as the model transcribed it (the CardSchema of PR 2). */
export interface ReadLine {
  as_written: string;
  kind: string;
  dose_number: number | null;
  date_as_written: string;
  date_iso: string | null;
  calendar: "gregorian" | "hijri" | "unclear";
  date_is: "given" | "next_appointment" | "unclear";
  place: string | null;
  batch: string | null;
  confidence: "high" | "low";
}

/** The whole page. The birth date is used once for the wrong-child check and never stored. */
export interface CardReading {
  is_vaccine_card: "yes" | "no" | "unclear";
  birth_date_on_card: string | null;
  lines: ReadLine[];
}

/** One line of the child's book, as `vaccines_list` returns it (only the fields used here). */
export interface BookLine {
  id: string;
  visit: string;
  vaccine: string;
  dose: number;
  given: { given_on: string } | null;
}

/** What is wrong with a row's reading. The first four leave the date box empty. */
export type Flag = "before_birth" | "future" | "hijri" | "unreadable" | "swapped" | "hard_to_read" | "name_differs";

export type LineState =
  | "clear" // date filled, can be ticked
  | "check" // amber: the date box must be opened first
  | "empty_date" // a date must be typed first
  | "which_dose" // a dose must be picked from `options` first
  | "already" // in the book on the same date: nothing to save
  | "conflict" // in the book on another date: never changed from the card
  | "not_listed"; // not among the book's lines: kept as text, never a dose

/** One proposal line, as `vaccine_card_read_finish` stores it. Text fields are cut to 200 characters. */
export interface ProposalLine {
  as_written: string;
  kind: CardKind;
  dose: number | null;
  date_as_written: string;
  given_on: string | null;
  schedule_id: string | null;
  options: string[];
  flags: Flag[];
  state: LineState;
  place: string | null;
  batch: string | null;
  book_date: string | null;
}

export interface MatchContext {
  /** The child's birth date (YYYY-MM-DD), or null when the book has none. */
  birthDate: string | null;
  /** The home's today (YYYY-MM-DD). */
  today: string;
  /** The child's book: `vaccines_list(child).items`, the active lines of the child's kind. */
  book: BookLine[];
}

/** Every schedule line the book has or had, and its kind. Inactive lines are listed so a reactivated one still matches. */
export const SCHEDULE_KIND: Record<string, CardKind> = {
  bcg_1: "bcg", hepb_1: "hepb",
  hexa_1: "hexavalent", hexa_2: "hexavalent", hexa_3: "hexavalent",
  pcv_1: "pcv", pcv_2: "pcv", pcv_3: "pcv",
  rota_1: "rota", rota_2: "rota", rota_3: "rota",
  bopv_1: "opv", bopv_2: "opv",
  mmr_1: "mmr", mmr_2: "mmr", var_1: "varicella", var_2: "varicella", mmrv_s: "mmrv",
  penta_4: "pentavalent", dtap_5: "dtap_ipv", tdap_6: "tdap",
  flu_1: "flu", hepa_1: "hepa", hepa_2: "hepa",
  menacwy_1: "menacwy", menacwy_2: "menacwy", menacwy_3: "menacwy", hpv_1: "hpv",
};

/**
 * Brand and family names to a kind, most specific first ("Infanrix hexa" before "Infanrix-IPV",
 * "Priorix-Tetra" before "Priorix"). Arabic family names as clinics in the UAE write them.
 */
const ALIASES: [CardKind, RegExp][] = [
  ["hexavalent", /hexyon|hexaxim|hexacima|vaxelis|infanrix[\s-]*hexa|hexa|6[\s-]*in[\s-]*1|dtap.{0,12}hep[\s-]*b|سداسي/i],
  ["pentavalent", /pentaxim|pentacel|pediacel|infanrix[\s-]*ipv[\s+-]*hib|dtap.{0,6}ipv.{0,6}hib|dtap.{0,6}hib.{0,6}ipv|5[\s-]*in[\s-]*1|خماسي/i],
  ["dtap_ipv", /tetraxim|infanrix[\s-]*ipv|quadracel|kinrix|repevax|dtap.{0,6}ipv|4[\s-]*in[\s-]*1|رباعي/i],
  ["tdap", /boostrix|adacel|tdap/i],
  ["mmrv", /priorix[\s-]*tetra|proquad|mmrv/i],
  ["mmr", /priorix|m[\s-]*m[\s-]*r|measles|الحصبة/i],
  ["varicella", /varilrix|varivax|varicella|chicken\s*pox|الجديري/i],
  ["pcv", /prevenar|prevnar|synflorix|vaxneuvance|\bpcv|pneumo|الرئوي/i],
  ["rota", /rotarix|rotateq|rota|روتا/i],
  ["bcg", /\bbcg|السل|الدرن/i],
  ["hepa", /havrix|vaqta|avaxim|hep(atitis)?[\s-]*a\b|الكبد\s*(الوبائي\s*)?أ/i],
  ["hepb", /engerix|hbvaxpro|euvax|hep(atitis)?[\s-]*b\b|\bhbv\b|الكبد\s*(الوبائي\s*)?ب/i],
  ["opv", /\bb?opv\b|oral\s*polio|polio\s*drops|شلل.{0,12}فموي/i],
  ["ipv", /imovax|\bipv\b/i],
  ["menacwy", /menactra|menveo|nimenrix|menquadfi|acwy|السحائي|السحايا/i],
  ["menb", /bexsero|trumenba|men[\s-]*b\b/i],
  ["hpv", /gardasil|cervarix|\bhpv/i],
  ["flu", /vaxigrip|fluarix|influvac|flucelvax|influenza|\bflu\b|الإنفلونزا|الانفلونزا/i],
  ["dtap", /\bdtap\b|\bdtp\b|الثلاثي/i],
  ["hib", /\bhib\b/i],
];

/** The kind the card's words name, or null when they name none of them. */
export function aliasKind(asWritten: string): CardKind | null {
  for (const [kind, re] of ALIASES) if (re.test(asWritten)) return kind;
  return null;
}

/** Arabic-Indic and Eastern Arabic-Indic digits to 0-9, and the Arabic date separators to "/". */
export function normaliseDigits(s: string): string {
  return s
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u060c\u066b\u066c\u2044\u2215]/g, "/");
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function iso(y: number, m: number, d: number): string | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2199) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** A two-digit year: this century, unless that is after next year (then the last). */
function fullYear(y: number, today: string): number {
  if (y >= 100) return y;
  const thisYear = Number(today.slice(0, 4));
  const c = 2000 + y;
  return c > thisYear + 1 ? 1900 + y : c;
}

export interface CardDate {
  /** The date the box is filled with, or null. */
  iso: string | null;
  /** The other reading when day and month could be swapped (both valid, on or after birth, not ahead of today). */
  swapped: string | null;
  /** Why the box is empty, when it is. */
  empty: "before_birth" | "future" | "hijri" | "unreadable" | null;
  /** The written date could not be read and the model's own reading was used. */
  fromHint: boolean;
}

/**
 * The card's date as written, day first (the UAE way) unless it can only be month first.
 * `isoHint` (the model's own reading) is used only when the written form cannot be read.
 */
export function readCardDate(written: string, isoHint: string | null, calendar: ReadLine["calendar"], birth: string | null, today: string): CardDate {
  if (calendar === "hijri") return { iso: null, swapped: null, empty: "hijri", fromHint: false };
  const s = normaliseDigits(written ?? "").trim().toLowerCase();
  let main: string | null = null;
  let other: string | null = null;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})\s*[/.\-\s]\s*(\d{1,2})\s*[/.\-\s]\s*(\d{1,2})$/))) {
    main = iso(Number(m[1]), Number(m[2]), Number(m[3]));
  } else if ((m = s.match(/^(\d{1,2})\s*[/.\-\s]\s*(\d{1,2})\s*[/.\-\s]\s*(\d{2}|\d{4})$/))) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = fullYear(Number(m[3]), today);
    const dayFirst = iso(y, b, a);
    const monthFirst = iso(y, a, b);
    main = dayFirst ?? monthFirst;
    if (dayFirst && monthFirst && a !== b) other = monthFirst;
  } else if ((m = s.match(/^(\d{1,2})\s*[/.\-\s]?\s*([a-z]{3,9})\.?\s*[/.\-\s,]?\s*(\d{2}|\d{4})$/))) {
    const mo = MONTHS[m[2].slice(0, m[2] === "sept" ? 4 : 3)];
    if (mo) main = iso(fullYear(Number(m[3]), today), mo, Number(m[1]));
  } else if ((m = s.match(/^([a-z]{3,9})\.?\s*(\d{1,2}),?\s*(\d{2}|\d{4})$/))) {
    const mo = MONTHS[m[1].slice(0, 3)];
    if (mo) main = iso(fullYear(Number(m[3]), today), mo, Number(m[2]));
  }
  let fromHint = false;
  if (!main && isoHint && /^\d{4}-\d{2}-\d{2}$/.test(isoHint)) {
    main = iso(Number(isoHint.slice(0, 4)), Number(isoHint.slice(5, 7)), Number(isoHint.slice(8, 10)));
    fromHint = main !== null;
  }
  if (!main) return { iso: null, swapped: null, empty: "unreadable", fromHint: false };
  if (main > today) return { iso: null, swapped: null, empty: "future", fromHint };
  if (birth && main < birth) return { iso: null, swapped: null, empty: "before_birth", fromHint };
  const otherFits = other !== null && other <= today && (!birth || other >= birth);
  return { iso: main, swapped: otherFits ? other : null, empty: null, fromHint };
}

/** The card's birth date against the child's: true when they differ (a swap of day and month still differs). */
export function birthDiffers(cardBirth: string | null, childBirth: string | null): boolean {
  if (!cardBirth || !childBirth) return false;
  return cardBirth.slice(0, 10) !== childBirth.slice(0, 10);
}

function cut(s: string | null | undefined, n = 200): string | null {
  if (s === null || s === undefined) return null;
  const t = String(s).trim();
  return t ? t.slice(0, n) : null;
}

function asKind(k: string): CardKind {
  return (CARD_KINDS as readonly string[]).includes(k) ? (k as CardKind) : "other";
}

interface Row {
  line: ReadLine;
  kind: CardKind;
  date: CardDate;
  flags: Flag[];
  scheduleId: string | null;
  options: string[];
  state: LineState | null;
}

/**
 * The proposal for one page. Next-appointment dates are dropped (not a dose); every other card
 * row is one line, in the card's order. No line is ticked: the caller starts with nothing ticked.
 */
export function matchCard(reading: CardReading, ctx: MatchContext): ProposalLine[] {
  const rows: Row[] = [];
  for (const line of reading.lines) {
    if (line.date_is === "next_appointment") continue;
    const said = asKind(line.kind);
    const named = aliasKind(line.as_written ?? "");
    const kind = said === "other" && named ? named : said;
    const date = readCardDate(line.date_as_written, line.date_iso, line.calendar, ctx.birthDate, ctx.today);
    // In the order a row shows its one reason: why the box is empty, then what to check.
    const flags: Flag[] = [];
    if (date.empty) flags.push(date.empty);
    if (date.swapped) flags.push("swapped");
    if (line.confidence === "low" || (date.fromHint && !date.empty)) flags.push("hard_to_read");
    if (named && named !== kind) flags.push("name_differs");
    rows.push({ line, kind, date, flags, scheduleId: null, options: [], state: null });
  }

  // Separate components written on one date (DTaP, Hib, IPV with hepatitis B): the hepatitis B
  // row of that date is a component too, not the birth dose. All go to "not in the book's list".
  const componentDates = new Set(rows.filter((r) => ["dtap", "hib", "ipv"].includes(r.kind) && r.date.iso).map((r) => r.date.iso));
  for (const r of rows) if (r.kind === "hepb" && r.date.iso && componentDates.has(r.date.iso) && rows.some((o) => o !== r && o.kind !== "hepb" && o.date.iso === r.date.iso && ["dtap", "hib", "ipv"].includes(o.kind))) r.state = "not_listed";

  const byKind = new Map<CardKind, Row[]>();
  for (const r of rows) {
    if (r.state) continue;
    const list = byKind.get(r.kind) ?? [];
    list.push(r);
    byKind.set(r.kind, list);
  }

  for (const [kind, group] of byKind) {
    const candidates = ctx.book.filter((b) => SCHEDULE_KIND[b.id] === kind).sort((a, b) => a.dose - b.dose);
    if (kind === "other" || candidates.length === 0) {
      for (const r of group) r.state = "not_listed";
      continue;
    }
    const taken = new Set<string>();
    const take = (r: Row, b: BookLine) => {
      r.scheduleId = b.id;
      taken.add(b.id);
    };
    // 1. A written dose number picks its line.
    for (const r of group) {
      if (r.line.dose_number === null) continue;
      const b = candidates.find((c) => c.dose === r.line.dose_number);
      if (!b) r.state = "not_listed";
      else if (!taken.has(b.id)) take(r, b);
    }
    // 2. A row with no number on the date a line is already in the book is that line.
    for (const r of group) {
      if (r.scheduleId || r.state || r.line.dose_number !== null || !r.date.iso) continue;
      const b = candidates.find((c) => !taken.has(c.id) && c.given?.given_on === r.date.iso);
      if (b) take(r, b);
    }
    // 3. The rest with no number, in date order, onto the lines left, in dose order. There is no
    //    clear order, so "Which dose?", for: two rows on one date; a row with no date while two
    //    lines are left; a row whose next line is in the book on another date (it may be that
    //    dose with another date, or a later one).
    const rest = group.filter((r) => !r.scheduleId && !r.state && r.line.dose_number === null);
    const dated = rest.filter((r) => r.date.iso).sort((a, b) => (a.date.iso! < b.date.iso! ? -1 : a.date.iso! > b.date.iso! ? 1 : 0));
    const undated = rest.filter((r) => !r.date.iso);
    for (let i = 0; i < dated.length; i++) {
      const r = dated[i];
      const left = candidates.filter((c) => !taken.has(c.id));
      if (left.length === 0) {
        r.state = "not_listed";
        continue;
      }
      const tie = dated.some((o, j) => j !== i && o.date.iso === r.date.iso);
      if ((tie || left[0].given) && left.length > 1) {
        r.state = "which_dose";
        r.options = left.map((c) => c.id);
        continue;
      }
      take(r, left[0]);
    }
    for (const r of undated) {
      const left = candidates.filter((c) => !taken.has(c.id));
      if (left.length === 0) r.state = "not_listed";
      else if (left.length === 1) take(r, left[0]);
      else {
        r.state = "which_dose";
        r.options = left.map((c) => c.id);
      }
    }
    // A numbered row whose line another row took asks which.
    for (const r of group) {
      if (r.scheduleId || r.state) continue;
      const left = candidates.filter((c) => !taken.has(c.id));
      if (left.length === 0) r.state = "not_listed";
      else {
        r.state = "which_dose";
        r.options = left.map((c) => c.id);
      }
    }
  }

  return rows.map((r) => {
    const book = r.scheduleId ? ctx.book.find((b) => b.id === r.scheduleId) ?? null : null;
    let state: LineState;
    let bookDate: string | null = null;
    if (r.state) state = r.state;
    else if (book?.given) {
      bookDate = book.given.given_on;
      state = r.date.iso && r.date.iso !== book.given.given_on ? "conflict" : "already";
    } else if (r.date.empty) state = "empty_date";
    else if (r.flags.length > 0) state = "check";
    else state = "clear";
    return {
      as_written: cut(r.line.as_written) ?? "",
      kind: r.kind,
      dose: Number.isInteger(r.line.dose_number) ? r.line.dose_number : null,
      date_as_written: cut(r.line.date_as_written) ?? "",
      given_on: r.date.iso,
      schedule_id: state === "not_listed" || state === "which_dose" ? null : r.scheduleId,
      options: r.options,
      flags: r.flags,
      state,
      place: cut(r.line.place),
      batch: cut(r.line.batch),
      book_date: bookDate,
    };
  });
}

/**
 * May this line be ticked now? Clear lines may; amber ones once their date box was opened; an
 * empty date once one is typed; "which dose" once one is picked and its date has had the same step
 * (typed when empty, opened when flagged); nothing in the book or off it.
 */
export function canTick(line: ProposalLine, done: { opened?: boolean; typedDate?: string | null; picked?: string | null } = {}): boolean {
  switch (line.state) {
    case "clear":
      return true;
    case "check":
      return !!done.opened;
    case "empty_date":
      return !!done.typedDate;
    case "which_dose":
      // The dose picked, and the date's own step too: typed when the card gave none, looked at when flagged.
      if (!done.picked || !line.options.includes(done.picked)) return false;
      if (!line.given_on) return !!done.typedDate;
      return line.flags.length === 0 || !!done.opened;
    default:
      return false;
  }
}

/** The one reason a row shows, about the reading only, or null (the amber pill alone). `name` is the child's. */
export function reasonText(flag: Flag, name: string): string | null {
  switch (flag) {
    case "before_birth":
      return `The card's date is before ${name} was born.`;
    case "future":
      return "That date is in the future.";
    case "hijri":
    case "unreadable":
      return "Not a date the app can use. Type it in.";
    case "swapped":
      return "day and month could be swapped";
    case "hard_to_read":
      return "hard to read";
    case "name_differs":
      return null;
  }
}

/** The reason a line shows: the first of its flags, or none. */
export function lineReason(line: ProposalLine, name: string): string | null {
  for (const f of line.flags) {
    const t = reasonText(f, name);
    if (t) return t;
  }
  return null;
}

/** The amber pill's words, for a line in the "check" state. */
export const CHECK_PILL = "check the date";
