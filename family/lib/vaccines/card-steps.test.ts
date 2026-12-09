import { test } from "node:test";
import assert from "node:assert/strict";
import { matchCard, type ProposalLine } from "./card-match.ts";
import { birthQuestion, buildSteps, cardWords, changeOptions, confirmLines, doneSentence, fmtDay, greyWords, lineTitle, liveLine, shortVaccine } from "./card-steps.ts";
import { BIRTH, TODAY, book, row } from "../fixtures/vaccine-cards/readings.ts";

const page = (lines: ReturnType<typeof row>[], given: Record<string, string> = {}): ProposalLine[] =>
  matchCard({ is_vaccine_card: "yes", birth_date_on_card: null, lines }, { birthDate: BIRTH, today: TODAY, book: book(given) });

const TWO_MONTHS = [
  row("Hexyon", "hexavalent", "15/03/2025", { dose_number: 1 }),
  row("Prevenar 20", "pcv", "15/03/2025"),
  row("Rotarix", "rota", "15/03/2025"),
];

test("words: dates, names, the card's own words", () => {
  assert.equal(fmtDay("2026-03-12"), "12 Mar 2026");
  assert.equal(fmtDay("2025-01-01"), "1 Jan 2025");
  assert.equal(shortVaccine("Hexavalent (Infanrix Hexa)"), "Hexavalent");
  assert.equal(shortVaccine("Tdap booster"), "Tdap booster");
  const lines = page(TWO_MONTHS);
  assert.equal(lineTitle(lines[0], book()), "Hexavalent, dose 1");
  assert.equal(lineTitle(lines[1], book(), "pcv_2"), "Pneumococcal, dose 2");
  assert.equal(cardWords(lines[0]), "Card: Hexyon · 15/03/2025");
  assert.equal(birthQuestion("2025-05-03", "Maya", "2026-01-09"), "The card says born 3 May 2025. Maya: 9 Jan 2026. Is this Maya's card?");
  assert.equal(doneSentence({ 0: "saved", 1: "saved", 2: "not_listed", 3: "skipped" }, "Maya"), "Saved 2 doses to Maya's book. 1 line is not in the book's list.");
  assert.equal(doneSentence({ 0: "saved" }, "Maya"), "Saved 1 dose to Maya's book.");
  assert.equal(doneSentence({ 0: "already" }, "Maya"), "Nothing new was saved to Maya's book.");
});

test("one visit per step in the book's order, the lines off the book's list last", () => {
  const lines = page([row("Flu vaccine", "flu", "01/10/2025"), row("MMR", "mmr", "12/01/2026"), ...TWO_MONTHS]);
  const steps = buildSteps(lines, {}, book());
  assert.deepEqual(steps.map((s) => s.visit), ["2 months", "12 months", null]);
  assert.deepEqual(steps[0].lines.map((l) => l.line.schedule_id), ["hexa_1", "pcv_1", "rota_1"]);
  assert.equal(steps[2].lines[0].line.as_written, "Flu vaccine");
  // Nothing is ticked: a step starts with no edits, so Save sends nothing for it.
  assert.deepEqual(confirmLines(steps[0], {}).map((l) => "outcome" in l && l.outcome), ["skipped", "skipped", "skipped"]);
});

test("the check is rebuilt against the book as it is now", () => {
  const [hexa] = page(TWO_MONTHS);
  assert.equal(liveLine(hexa, book({ hexa_1: "2025-03-15" })).state, "already");
  const c = liveLine(hexa, book({ hexa_1: "2025-03-20" }));
  assert.equal(c.state, "conflict");
  assert.equal(c.book_date, "2025-03-20");
  // In the book on another date when read, undone since: clear to tick now.
  const read = page(TWO_MONTHS, { hexa_1: "2025-03-20" })[0];
  assert.equal(read.state, "conflict");
  assert.equal(liveLine(read, book()).state, "clear");
});

test("a line decided from the card is never offered again, even after its dose is undone in the book", () => {
  const lines = page(TWO_MONTHS);
  // Hexavalent was saved from this card, then undone in the book; PCV and rota are still open.
  const steps = buildSteps(lines, { 0: "saved" }, book());
  const hexa = steps[0].lines.find((l) => l.idx === 0)!;
  assert.equal(hexa.decided, "saved");
  assert.deepEqual(greyWords(hexa, book()), ["Saved from this card, then undone in the book.", "Add it in the book by hand."]);
  assert.deepEqual(greyWords(hexa, book({ hexa_1: "2025-03-15" })), ["Saved from this card"]);
  // Ticking it changes nothing: decided lines are never sent (the database refuses them too).
  const sent = confirmLines(steps[0], { 0: { ticked: true }, 1: { ticked: true } });
  assert.deepEqual(sent.map((l) => l.idx), [1, 2]);
  // Every line decided: no step left.
  assert.deepEqual(buildSteps(lines, { 0: "saved", 1: "skipped", 2: "already" }, book()), []);
});

test("Save sends the ticked rows as doses, the rest of the visit as skipped, a date in the book otherwise stays open", () => {
  const lines = page([TWO_MONTHS[0], TWO_MONTHS[1], row("Rotarix", "rota", "15/03/2025", { dose_number: 1 })], { rota_1: "2025-03-20" });
  const [step] = buildSteps(lines, {}, book({ rota_1: "2025-03-20" }));
  assert.equal(step.lines[2].line.state, "conflict");
  assert.deepEqual(greyWords(step.lines[2], book()), ["In the book: 20 Mar 2025. Card: 15 Mar 2025.", "To use the card's date, undo it in the book first."]);
  assert.deepEqual(confirmLines(step, { 0: { ticked: true, place: "Clinic" } }), [
    { idx: 0, schedule_id: "hexa_1", given_on: "2025-03-15", place: "Clinic", batch: null },
    { idx: 1, outcome: "skipped" },
  ]);
  // "Skip this visit": every open row, the one on another date too.
  assert.deepEqual(confirmLines(step, { 0: { ticked: true } }, true).map((l) => "outcome" in l && l.outcome), ["skipped", "skipped", "skipped"]);
  // "Not one of these" keeps the row as text.
  assert.deepEqual(confirmLines(step, { 1: { notOne: true } })[1], { idx: 1, outcome: "not_listed" });
});

test("Change offers the same kind's open lines, never one another row holds", () => {
  const lines = page([row("Prevenar", "pcv", "15/03/2025"), row("Prevenar", "pcv", "15/05/2025")]);
  // The two rows are in two visits' steps; the choice looks across the whole reading.
  const steps = buildSteps(lines, {}, book());
  assert.deepEqual(steps.map((s) => s.visit), ["2 months", "4 months"]);
  const all = steps.flatMap((s) => s.lines);
  assert.deepEqual(changeOptions(all[0], all, book()).map((b) => b.id), ["pcv_1", "pcv_3"]);
  assert.deepEqual(changeOptions(all[0], all, book({ pcv_3: "2025-07-15" })).map((b) => b.id), ["pcv_1"]);
  // A pick moves the hold: the other row's line is free once it picked another.
  assert.deepEqual(changeOptions(all[0], all, book(), { 1: "pcv_3" }).map((b) => b.id), ["pcv_1", "pcv_2"]);
});

test("no sentence here speaks of timing", () => {
  const all = [
    ...greyWords({ idx: 0, decided: "saved", line: page(TWO_MONTHS)[0] }, book())!,
    doneSentence({ 0: "saved", 1: "not_listed" }, "Maya"),
    birthQuestion("2025-05-03", "Maya", BIRTH),
  ].join(" ");
  assert.doesNotMatch(all, /\b(late|overdue|catch|should|must)\b/i);
});
