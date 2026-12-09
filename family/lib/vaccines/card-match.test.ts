import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CARD_KINDS, CHECK_PILL, SCHEDULE_KIND, aliasKind, birthDiffers, canTick, lineReason, matchCard, normaliseDigits, readCardDate, reasonText,
  type Flag, type ProposalLine,
} from "./card-match.ts";
import { ACTIVE_LINES, BIRTH, FIXTURES, TODAY, book, row } from "../fixtures/vaccine-cards/readings.ts";

const ctx = (given: Record<string, string> = {}) => ({ birthDate: BIRTH, today: TODAY, book: book(given) });

test("every active line of the book has a kind, and every kind is one the model may give", () => {
  assert.equal(ACTIVE_LINES.length, 22);
  for (const l of ACTIVE_LINES) {
    assert.ok(SCHEDULE_KIND[l.id], `${l.id} has no kind`);
    assert.ok((CARD_KINDS as readonly string[]).includes(SCHEDULE_KIND[l.id]));
  }
});

for (const f of FIXTURES) {
  test(`fixture: ${f.name}`, () => {
    const out = matchCard(f.reading, ctx(f.given));
    assert.equal(out.length, f.expect.length, "one line per card row, next appointments dropped");
    f.expect.forEach((e, i) => {
      const got = out[i];
      const where = `line ${i} (${got.as_written} ${got.date_as_written})`;
      assert.equal(got.schedule_id, e.schedule_id, `${where}: schedule`);
      assert.equal(got.state, e.state, `${where}: state`);
      assert.equal(got.given_on, e.given_on, `${where}: date`);
      if (e.flags) assert.deepEqual(got.flags, e.flags, `${where}: flags`);
      if (e.options) assert.deepEqual(got.options, e.options, `${where}: options`);
      if (e.book_date) assert.equal(got.book_date, e.book_date, `${where}: book date`);
    });
  });
}

const all = (): ProposalLine[] => FIXTURES.flatMap((f) => matchCard(f.reading, ctx(f.given)));

test("no line comes ticked, and none can be ticked without a person's step unless it is clear", () => {
  for (const l of all()) {
    assert.ok(!("ticked" in l), "a proposal line has no tick of its own");
    assert.equal(canTick(l), l.state === "clear", `${l.as_written}: ${l.state}`);
  }
  const amber = all().find((l) => l.state === "check")!;
  assert.equal(canTick(amber, { opened: true }), true, "amber after its date box was opened");
  const empty = all().find((l) => l.state === "empty_date")!;
  assert.equal(canTick(empty, { typedDate: "2025-03-14" }), true, "an empty date after one is typed");
  const which = all().find((l) => l.state === "which_dose")!;
  const pick = which.options[0];
  const dated: ProposalLine = { ...which, given_on: "2025-01-01", flags: [] };
  assert.equal(canTick(dated, { picked: pick }), true, "which dose, with a clear date, after one is picked");
  assert.equal(canTick(dated, { picked: "mmr_1" }), false, "but not a line it was not offered");
  const undated: ProposalLine = { ...which, given_on: null, flags: ["unreadable"] };
  assert.equal(canTick(undated, { picked: pick }), false, "which dose with no date: picking is not enough");
  assert.equal(canTick(undated, { picked: pick, typedDate: "2025-01-01" }), true, "once a date is typed too");
  const doubtful: ProposalLine = { ...which, given_on: "2025-01-02", flags: ["swapped"] };
  assert.equal(canTick(doubtful, { picked: pick }), false, "which dose with a flagged date: picking is not enough");
  assert.equal(canTick(doubtful, { picked: pick, opened: true }), true, "once its date box was opened too");
  const fromCards = all().filter((l) => l.state === "which_dose" && !l.given_on);
  assert.ok(fromCards.length > 0, "a fixture card has an undated which-dose row");
  for (const l of fromCards) assert.equal(canTick(l, { picked: l.options[0] }), false, `${l.as_written}: needs a date as well`);
  for (const l of all().filter((x) => ["already", "conflict", "not_listed"].includes(x.state))) {
    assert.equal(canTick(l, { opened: true, typedDate: "2025-01-01", picked: "hexa_1" }), false, `${l.state} never`);
  }
});

test("two rows never take one line on a page", () => {
  for (const f of FIXTURES) {
    const ids = matchCard(f.reading, ctx(f.given)).map((l) => l.schedule_id).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, f.name);
  }
});

test("only lines with a schedule line, a state that is not 'not listed' and no 'which dose' carry a schedule id", () => {
  for (const l of all()) {
    if (l.state === "not_listed" || l.state === "which_dose") assert.equal(l.schedule_id, null);
    else assert.ok(l.schedule_id && ACTIVE_LINES.some((a) => a.id === l.schedule_id), `${l.as_written}: ${l.schedule_id}`);
  }
});

test("a next-appointment date is never a line", () => {
  const out = matchCard({ is_vaccine_card: "yes", birth_date_on_card: null, lines: [row("Hexyon", "hexavalent", "15/07/2025", { date_is: "next_appointment" })] }, ctx());
  assert.deepEqual(out, []);
});

test("every empty-date reason, and the amber ones, in the words the screen shows", () => {
  const seen = new Set<Flag>(all().flatMap((l) => l.flags));
  for (const f of ["before_birth", "future", "hijri", "unreadable", "swapped", "hard_to_read", "name_differs"] as Flag[]) assert.ok(seen.has(f), `a fixture shows ${f}`);
  assert.equal(reasonText("before_birth", "Lana"), "The card's date is before Lana was born.");
  assert.equal(reasonText("future", "Lana"), "That date is in the future.");
  assert.equal(reasonText("hijri", "Lana"), "Not a date the app can use. Type it in.");
  assert.equal(reasonText("unreadable", "Lana"), "Not a date the app can use. Type it in.");
  assert.equal(reasonText("swapped", "Lana"), "day and month could be swapped");
  assert.equal(reasonText("hard_to_read", "Lana"), "hard to read");
  assert.equal(reasonText("name_differs", "Lana"), null, "a name that differs shows only the pill");
  assert.ok(CHECK_PILL.length <= 14, "the pill does not wrap");
  const both = matchCard({ is_vaccine_card: "yes", birth_date_on_card: null, lines: [row("Rotarix", "pcv", "03/04/2025", { dose_number: 1, confidence: "low" })] }, ctx())[0];
  assert.deepEqual(both.flags, ["swapped", "hard_to_read", "name_differs"]);
  assert.equal(lineReason(both, "Lana"), "day and month could be swapped", "at most one reason: the first that has words");
});

test("no sentence speaks of timing or what to do", () => {
  const words = (["before_birth", "future", "hijri", "unreadable", "swapped", "hard_to_read", "name_differs"] as Flag[])
    .map((f) => reasonText(f, "Lana") ?? "").concat(CHECK_PILL);
  for (const w of words) assert.doesNotMatch(w, /\b(late|overdue|catch|should|must)/i, w);
});

test("day first, unless the card can only be month first; a swap is flagged only when both readings fit", () => {
  assert.deepEqual(readCardDate("03/04/2025", null, "gregorian", BIRTH, TODAY), { iso: "2025-04-03", swapped: "2025-03-04", empty: null, fromHint: false });
  assert.equal(readCardDate("04/13/2025", null, "gregorian", BIRTH, TODAY).iso, "2025-04-13");
  assert.equal(readCardDate("04/13/2025", null, "gregorian", BIRTH, TODAY).swapped, null);
  // 5 January is before the birth: no swap to offer, and the day-first date is refused.
  assert.equal(readCardDate("05/01/2025", null, "gregorian", BIRTH, TODAY).empty, "before_birth");
  // 1 March 2026 is today, 3 January 2026 fits too.
  assert.equal(readCardDate("01/03/2026", null, "gregorian", BIRTH, TODAY).swapped, "2026-01-03");
  // 2 December 2026 is ahead of today; the box stays empty rather than guess 12 February.
  assert.equal(readCardDate("02/12/2026", null, "gregorian", BIRTH, TODAY).empty, "future");
  // The same day and month cannot be swapped.
  assert.equal(readCardDate("05/05/2025", null, "gregorian", BIRTH, TODAY).swapped, null);
  assert.equal(readCardDate("31/02/2025", null, "gregorian", BIRTH, TODAY).empty, "unreadable");
  assert.equal(readCardDate("2025-03-14", null, "gregorian", BIRTH, TODAY).iso, "2025-03-14");
  assert.equal(readCardDate("14/3/25", null, "gregorian", BIRTH, TODAY).iso, "2025-03-14", "a two-digit year is this century");
  assert.equal(readCardDate("14/03/2025", null, "hijri", BIRTH, TODAY).empty, "hijri");
});

test("Arabic-Indic and Eastern Arabic-Indic digits are digits", () => {
  assert.equal(normaliseDigits("١٤/٠٣/٢٠٢٥"), "14/03/2025");
  assert.equal(normaliseDigits("۱۶/۰۵/۲۰۲۵"), "16/05/2025");
  assert.equal(normaliseDigits("١٤،٠٣،٢٠٢٥"), "14/03/2025");
});

test("brand names map to the book's kinds", () => {
  const cases: [string, string][] = [
    ["Hexyon", "hexavalent"], ["Hexaxim", "hexavalent"], ["Infanrix hexa", "hexavalent"], ["Infanrix-Hexa", "hexavalent"], ["DTaP-IPV-HepB-Hib", "hexavalent"],
    ["Prevenar 13", "pcv"], ["Prevenar 20", "pcv"], ["Synflorix", "pcv"], ["Vaxneuvance", "pcv"],
    ["Rotarix", "rota"], ["RotaTeq", "rota"],
    ["Priorix", "mmr"], ["M-M-R II", "mmr"], ["Priorix-Tetra", "mmrv"], ["ProQuad", "mmrv"],
    ["Varilrix", "varicella"], ["Varivax", "varicella"],
    ["Pentaxim", "pentavalent"], ["Infanrix-IPV+Hib", "pentavalent"], ["Tetraxim", "dtap_ipv"], ["Infanrix-IPV", "dtap_ipv"],
    ["Boostrix", "tdap"], ["Gardasil 9", "hpv"], ["Nimenrix", "menacwy"], ["Bexsero", "menb"],
    ["Engerix-B", "hepb"], ["Hepatitis B", "hepb"], ["Havrix", "hepa"], ["Hepatitis A", "hepa"],
    ["bOPV", "opv"], ["IPV", "ipv"], ["BCG", "bcg"], ["Vaxigrip Tetra", "flu"], ["DTaP", "dtap"], ["Hib", "hib"],
    ["سداسي", "hexavalent"], ["روتا", "rota"], ["المكورات الرئوية", "pcv"], ["الحصبة", "mmr"],
  ];
  for (const [w, k] of cases) assert.equal(aliasKind(w), k, w);
  assert.equal(aliasKind("Yellow fever"), null);
});

test("the wrong-child check: the card's birth date against the child's", () => {
  assert.equal(birthDiffers("2025-05-03", "2026-01-09"), true);
  assert.equal(birthDiffers("2025-01-10", BIRTH), false);
  assert.equal(birthDiffers(null, BIRTH), false, "no birth date on the card: nothing to ask");
});

test("text is cut to 200 characters, as the database takes it", () => {
  const long = "x".repeat(500);
  const [l] = matchCard({ is_vaccine_card: "yes", birth_date_on_card: null, lines: [row(long, "other", "14/03/2025", { place: long, batch: long })] }, ctx());
  assert.equal(l.as_written.length, 200);
  assert.equal(l.place!.length, 200);
  assert.equal(l.batch!.length, 200);
});
