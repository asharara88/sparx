/**
 * Made-up vaccine card readings for lib/vaccines/card-match.test.ts. No real card, child or
 * clinic. Each fixture is what the model might return for one page (`CardReading`), the child's
 * book at that moment, and the proposal the matcher must give: per line, the book line it is,
 * its state, the date in the box and its flags.
 *
 * The test child was born on 10 January 2025; "today" is 1 March 2026.
 */
import type { BookLine, CardReading, Flag, LineState, ReadLine } from "../../vaccines/card-match.ts";

export const BIRTH = "2025-01-10";
export const TODAY = "2026-03-01";

/** The 22 active lines of the book (vaccine_schedule where is_active, kind child), as on main. */
export const ACTIVE_LINES: { id: string; visit: string; vaccine: string; dose: number }[] = [
  { id: "bcg_1", visit: "Birth", vaccine: "BCG (tuberculosis)", dose: 1 },
  { id: "hepb_1", visit: "Birth", vaccine: "Hepatitis B", dose: 1 },
  { id: "hexa_1", visit: "2 months", vaccine: "Hexavalent (Infanrix Hexa)", dose: 1 },
  { id: "pcv_1", visit: "2 months", vaccine: "Pneumococcal (Prevenar 20)", dose: 1 },
  { id: "rota_1", visit: "2 months", vaccine: "Rotavirus (Rotarix, oral)", dose: 1 },
  { id: "hexa_2", visit: "4 months", vaccine: "Hexavalent (Infanrix Hexa)", dose: 2 },
  { id: "pcv_2", visit: "4 months", vaccine: "Pneumococcal (Prevenar 20)", dose: 2 },
  { id: "rota_2", visit: "4 months", vaccine: "Rotavirus (Rotarix, oral)", dose: 2 },
  { id: "hexa_3", visit: "6 months", vaccine: "Hexavalent (Infanrix Hexa)", dose: 3 },
  { id: "pcv_3", visit: "6 months", vaccine: "Pneumococcal (Prevenar 20)", dose: 3 },
  { id: "bopv_1", visit: "6 months", vaccine: "Oral polio (bOPV)", dose: 1 },
  { id: "mmr_1", visit: "12 months", vaccine: "MMR (measles, mumps, rubella)", dose: 1 },
  { id: "var_1", visit: "12 months", vaccine: "Chickenpox (varicella)", dose: 1 },
  { id: "penta_4", visit: "18 months", vaccine: "DTaP-Hib-IPV booster", dose: 4 },
  { id: "bopv_2", visit: "18 months", vaccine: "Oral polio (bOPV)", dose: 2 },
  { id: "mmr_2", visit: "18 months", vaccine: "MMR (measles, mumps, rubella)", dose: 2 },
  { id: "dtap_5", visit: "5 to 6 years", vaccine: "4-in-1 booster (DTaP, polio)", dose: 5 },
  { id: "mmrv_s", visit: "5 to 6 years", vaccine: "MMR and chickenpox (school entry)", dose: 3 },
  { id: "menacwy_2", visit: "10 to 11 years", vaccine: "Meningococcal ACWY", dose: 2 },
  { id: "hpv_1", visit: "13 years", vaccine: "HPV", dose: 1 },
  { id: "tdap_6", visit: "15 to 16 years", vaccine: "Tdap booster", dose: 6 },
  { id: "menacwy_3", visit: "16 to 18 years", vaccine: "Meningococcal ACWY", dose: 3 },
];

/** The book with these lines already given (schedule id to date). */
export function book(given: Record<string, string> = {}): BookLine[] {
  return ACTIVE_LINES.map((l) => ({ ...l, given: given[l.id] ? { given_on: given[l.id] } : null }));
}

/** One card row; the rest of its fields default to a clear, printed, given dose. */
export function row(as_written: string, kind: string, date_as_written: string, more: Partial<ReadLine> = {}): ReadLine {
  return {
    as_written, kind, date_as_written, dose_number: null, date_iso: null, calendar: "gregorian", date_is: "given",
    place: null, batch: null, confidence: "high", ...more,
  };
}

export interface Expect {
  schedule_id: string | null;
  state: LineState;
  given_on: string | null;
  flags?: Flag[];
  options?: string[];
  book_date?: string;
}

export interface Fixture {
  name: string;
  reading: CardReading;
  given?: Record<string, string>;
  expect: Expect[];
}

const page = (lines: ReadLine[], birth: string | null = "2025-01-10"): CardReading => ({ is_vaccine_card: "yes", birth_date_on_card: birth, lines });

export const FIXTURES: Fixture[] = [
  {
    name: "English print, birth to 4 months, with a next appointment",
    reading: page([
      row("BCG", "bcg", "10-01-2025", { dose_number: 1, place: "Corniche Hospital" }),
      row("Engerix-B (Hep B) birth dose", "hepb", "10/01/2025", { dose_number: 1 }),
      row("Hexyon", "hexavalent", "14/03/2025", { dose_number: 1, batch: "X1234" }),
      row("Prevenar 13", "pcv", "14/03/2025", { dose_number: 1 }),
      row("Rotarix", "rota", "14/03/2025", { dose_number: 1 }),
      row("Hexyon", "hexavalent", "16/05/2025", { dose_number: 2 }),
      row("Prevenar 13", "pcv", "16/05/2025"),
      row("Rotarix", "rota", "16.05.2025"),
      row("Hexyon", "hexavalent", "15/07/2025", { date_is: "next_appointment" }),
    ]),
    expect: [
      // 10 January or 1 October: both after birth and before today.
      { schedule_id: "bcg_1", state: "check", given_on: "2025-01-10", flags: ["swapped"] },
      { schedule_id: "hepb_1", state: "check", given_on: "2025-01-10", flags: ["swapped"] },
      { schedule_id: "hexa_1", state: "clear", given_on: "2025-03-14", flags: [] },
      { schedule_id: "pcv_1", state: "clear", given_on: "2025-03-14", flags: [] },
      { schedule_id: "rota_1", state: "clear", given_on: "2025-03-14", flags: [] },
      { schedule_id: "hexa_2", state: "clear", given_on: "2025-05-16", flags: [] },
      { schedule_id: "pcv_2", state: "clear", given_on: "2025-05-16", flags: [] },
      { schedule_id: "rota_2", state: "clear", given_on: "2025-05-16", flags: [] },
    ],
  },
  {
    name: "Handwritten Arabic names and Arabic-Indic digits, one hard to read",
    reading: page([
      row("سداسي", "hexavalent", "١٤/٠٣/٢٠٢٥"),
      row("روتا", "rota", "١٤/٠٣/٢٠٢٥"),
      row("المكورات الرئوية", "pcv", "١٤-٠٣-٢٥"),
      row("سداسي", "hexavalent", "۱۶/۰۵/۲۰۲۵", { confidence: "low" }),
    ]),
    expect: [
      { schedule_id: "hexa_1", state: "clear", given_on: "2025-03-14", flags: [] },
      { schedule_id: "rota_1", state: "clear", given_on: "2025-03-14", flags: [] },
      { schedule_id: "pcv_1", state: "clear", given_on: "2025-03-14", flags: [] },
      { schedule_id: "hexa_2", state: "check", given_on: "2025-05-16", flags: ["hard_to_read"] },
    ],
  },
  {
    name: "Day and month: swapped, month first only, and a swap that would be ahead of today",
    reading: page([
      row("Hexaxim", "hexavalent", "12/03/2025", { dose_number: 1 }),
      row("Hexaxim", "hexavalent", "05/13/2025", { dose_number: 2 }),
      row("Hexaxim", "hexavalent", "02/07/2025", { dose_number: 3 }),
    ]),
    expect: [
      // 12 March or 3 December 2025: both fit, so amber.
      { schedule_id: "hexa_1", state: "check", given_on: "2025-03-12", flags: ["swapped"] },
      // There is no 13th month: it can only be 13 May.
      { schedule_id: "hexa_2", state: "clear", given_on: "2025-05-13", flags: [] },
      // 2 July 2025, or 7 February 2025: both fit.
      { schedule_id: "hexa_3", state: "check", given_on: "2025-07-02", flags: ["swapped"] },
    ],
  },
  {
    name: "Dates the box cannot take: Hijri, before birth, in the future, unreadable",
    reading: page([
      row("BCG", "bcg", "15/07/1446", { calendar: "hijri" }),
      row("Hepatitis B", "hepb", "01/12/2024"),
      row("Hexyon", "hexavalent", "20/06/2026", { dose_number: 1 }),
      row("Prevenar 20", "pcv", "1?/0?/25", { dose_number: 1 }),
    ]),
    expect: [
      { schedule_id: "bcg_1", state: "empty_date", given_on: null, flags: ["hijri"] },
      { schedule_id: "hepb_1", state: "empty_date", given_on: null, flags: ["before_birth"] },
      { schedule_id: "hexa_1", state: "empty_date", given_on: null, flags: ["future"] },
      { schedule_id: "pcv_1", state: "empty_date", given_on: null, flags: ["unreadable"] },
    ],
  },
  {
    name: "Already in the book on the same date, and on another date",
    given: { hexa_1: "2025-03-14", pcv_1: "2025-03-12" },
    reading: page([
      row("Infanrix hexa", "hexavalent", "14/03/2025"),
      row("Prevenar 20", "pcv", "21/03/2025", { dose_number: 1 }),
      row("Rotarix", "rota", "14/03/2025"),
    ]),
    expect: [
      { schedule_id: "hexa_1", state: "already", given_on: "2025-03-14", book_date: "2025-03-14" },
      { schedule_id: "pcv_1", state: "conflict", given_on: "2025-03-21", book_date: "2025-03-12" },
      { schedule_id: "rota_1", state: "clear", given_on: "2025-03-14" },
    ],
  },
  {
    name: "A card row on a date the book has is that dose; the next asks which",
    given: { hexa_1: "2025-03-14", hexa_2: "2025-05-16" },
    reading: page([row("Hexyon", "hexavalent", "16/05/2025"), row("Hexyon", "hexavalent", "18/07/2025")]),
    expect: [
      { schedule_id: "hexa_2", state: "already", given_on: "2025-05-16", book_date: "2025-05-16" },
      // The book has dose 1 on another date: this may be dose 1 or dose 3, so the person picks.
      { schedule_id: null, state: "which_dose", given_on: "2025-07-18", options: ["hexa_1", "hexa_3"] },
    ],
  },
  {
    name: "Separate components on one date are not the 6-in-1, and their hepatitis B is not the birth dose",
    reading: page([
      row("Hep B", "hepb", "13/01/2025"),
      row("DTaP", "dtap", "14/03/2025"),
      row("Hib", "hib", "14/03/2025"),
      row("IPV", "ipv", "14/03/2025"),
      row("Hep B", "hepb", "14/03/2025"),
    ]),
    expect: [
      { schedule_id: "hepb_1", state: "clear", given_on: "2025-01-13" },
      { schedule_id: null, state: "not_listed", given_on: "2025-03-14" },
      { schedule_id: null, state: "not_listed", given_on: "2025-03-14" },
      { schedule_id: null, state: "not_listed", given_on: "2025-03-14" },
      { schedule_id: null, state: "not_listed", given_on: "2025-03-14" },
    ],
  },
  {
    name: "Separate components with no birth dose on the page: their hepatitis B still does not take the birth line",
    reading: page([
      row("DTaP", "dtap", "14/03/2025"),
      row("Hep B", "hepb", "14/03/2025"),
      row("IPV", "ipv", "14/03/2025"),
    ]),
    expect: [
      { schedule_id: null, state: "not_listed", given_on: "2025-03-14" },
      { schedule_id: null, state: "not_listed", given_on: "2025-03-14" },
      { schedule_id: null, state: "not_listed", given_on: "2025-03-14" },
    ],
  },
  {
    name: "Two rows for one dose: the second asks which",
    reading: page([
      row("Hexyon", "hexavalent", "14/03/2025", { dose_number: 1 }),
      row("Hexaxim", "hexavalent", "21/03/2025", { dose_number: 1 }),
    ]),
    expect: [
      { schedule_id: "hexa_1", state: "clear", given_on: "2025-03-14" },
      { schedule_id: null, state: "which_dose", given_on: "2025-03-21", options: ["hexa_2", "hexa_3"] },
    ],
  },
  {
    name: "A foreign 3-dose rotavirus: the third is not in the book's list",
    reading: page([
      row("RotaTeq", "rota", "14/03/2025"),
      row("RotaTeq", "rota", "16/05/2025"),
      row("RotaTeq", "rota", "18/07/2025"),
      row("RotaTeq", "rota", "18/07/2025", { dose_number: 3 }),
    ]),
    expect: [
      { schedule_id: "rota_1", state: "clear", given_on: "2025-03-14" },
      { schedule_id: "rota_2", state: "clear", given_on: "2025-05-16" },
      { schedule_id: null, state: "not_listed", given_on: "2025-07-18" },
      { schedule_id: null, state: "not_listed", given_on: "2025-07-18" },
    ],
  },
  {
    name: "Lines not among the book's: kept as text, and a brand name that fills in the kind",
    reading: page([
      row("Vaxigrip Tetra (flu)", "flu", "20/10/2025"),
      row("Bexsero", "menb", "14/03/2025"),
      row("Yellow fever", "other", "20/12/2025"),
      row("Priorix", "other", "13/01/2026"),
      row("Varivax", "varicella", "13/01/2026"),
      row("Something", "not-a-kind", "13/01/2026"),
    ]),
    expect: [
      { schedule_id: null, state: "not_listed", given_on: "2025-10-20" },
      { schedule_id: null, state: "not_listed", given_on: "2025-03-14" },
      { schedule_id: null, state: "not_listed", given_on: "2025-12-20" },
      { schedule_id: "mmr_1", state: "clear", given_on: "2026-01-13" },
      { schedule_id: "var_1", state: "clear", given_on: "2026-01-13" },
      { schedule_id: null, state: "not_listed", given_on: "2026-01-13" },
    ],
  },
  {
    name: "The card's words name another vaccine than the kind given: amber",
    reading: page([row("Rotarix", "pcv", "14/03/2025", { dose_number: 1 })]),
    expect: [{ schedule_id: "pcv_1", state: "check", given_on: "2025-03-14", flags: ["name_differs"] }],
  },
  {
    name: "No dates and no dose numbers: which dose",
    reading: page([
      row("Prevenar", "pcv", "", { date_iso: null }),
      row("Prevenar", "pcv", "illegible"),
      row("Rotarix", "rota", "14/03/2025", { dose_number: 1 }),
      row("Rotarix", "rota", ""),
    ]),
    expect: [
      { schedule_id: null, state: "which_dose", given_on: null, flags: ["unreadable"], options: ["pcv_1", "pcv_2", "pcv_3"] },
      { schedule_id: null, state: "which_dose", given_on: null, flags: ["unreadable"], options: ["pcv_1", "pcv_2", "pcv_3"] },
      { schedule_id: "rota_1", state: "clear", given_on: "2025-03-14" },
      // One line left for it: rota_2, with the date to type.
      { schedule_id: "rota_2", state: "empty_date", given_on: null, flags: ["unreadable"] },
    ],
  },
  {
    name: "Month names and the model's own date when the written one cannot be read",
    reading: page([
      row("BCG", "bcg", "13 Jan 2025"),
      row("Hepatitis B", "hepb", "Jan 13, 2025"),
      row("Hexyon", "hexavalent", "smudged", { date_iso: "2025-03-14", dose_number: 1 }),
    ]),
    expect: [
      { schedule_id: "bcg_1", state: "clear", given_on: "2025-01-13" },
      { schedule_id: "hepb_1", state: "clear", given_on: "2025-01-13" },
      // The written date could not be read: the model's reading fills the box, amber.
      { schedule_id: "hexa_1", state: "check", given_on: "2025-03-14", flags: ["hard_to_read"] },
    ],
  },
];
