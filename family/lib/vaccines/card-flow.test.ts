import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Me, RpcError } from "../types.ts";
import { CARD_MAX_CHARS, CARD_WORDS, runCardRead, type CardAsk, type CardDeps, type CardModelAnswer } from "./card-flow.ts";
import { cardReadingOn } from "./card-switch.ts";
import { BIRTH, TODAY, book, row } from "../fixtures/vaccine-cards/readings.ts";
import type { CardReading } from "./card-match.ts";

// The route's flow with the model and the database stubbed: no call leaves this file.

const MAYA = "11111111-1111-4111-8111-111111111111";
const REX = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";

function member(role: "parent" | "family_carer" | "sitter" | "home_carer", more: Partial<Me> = {}): Me {
  const perms: Record<string, Record<string, boolean>> = {
    parent: { view: true, add: true, edit: true, delete: true },
    family_carer: { view: true, add: true, edit: true },
    sitter: { view: true, add: true },
    home_carer: {},
  };
  return {
    ok: true,
    platform: true,
    member: { id: "m1" },
    role: { id: role },
    permissions: { lana: perms[role], rex: perms[role] },
    household: { id: "h1", timezone: "Asia/Dubai", hidden_modules: [] },
    subjects: [
      { id: MAYA, module_id: "lana", kind: "child", name: "Maya", birth_date: BIRTH, names: {} },
      // A pet: the database no longer allows one, but should a subject ever be anything but a child.
      { id: REX, module_id: "rex", kind: "pet", name: "Rex", birth_date: null, names: {} },
    ],
    ...more,
  } as unknown as Me;
}

const PHOTO = `data:image/jpeg;base64,${"A".repeat(4000)}`;

const PAGE: CardReading = {
  is_vaccine_card: "yes",
  birth_date_on_card: BIRTH,
  lines: [row("Hexyon", "hexavalent", "15/03/2025", { dose_number: 1, place: "Clinic", batch: "B1" }), row("Prevenar 20", "pcv", "15/03/2025")],
};

interface Stub {
  calls: string[];
  finished: { id: string; lines: unknown; failed: boolean }[];
  audits: { answer: string; usage: unknown }[];
  deps: CardDeps;
}

function stub(over: Partial<{ start: RpcError; allowance: RpcError; read: CardModelAnswer | Error; finish: RpcError; book: null }> = {}): Stub {
  const s: Stub = { calls: [], finished: [], audits: [], deps: null as unknown as CardDeps };
  s.deps = {
    async start(subject) {
      s.calls.push(`start:${subject}`);
      return over.start ?? { ok: true, id: "read-1", name: "Maya", birth_date: BIRTH };
    },
    async allowance() {
      s.calls.push("allowance");
      return over.allowance ?? { ok: true };
    },
    async read(type, data) {
      s.calls.push(`read:${type}:${data.length}`);
      if (over.read instanceof Error) throw over.read;
      return over.read ?? { reading: PAGE, refusal: false, usage: { model: "stub-model", input_tokens: 3000, output_tokens: 1500, ms: 10 } };
    },
    async audit(answer, usage) {
      s.calls.push("audit");
      s.audits.push({ answer, usage });
    },
    async book(subject) {
      s.calls.push(`book:${subject}`);
      return over.book === null ? null : book();
    },
    async finish(id, lines, failed) {
      s.calls.push(failed ? "finish:failed" : "finish");
      s.finished.push({ id, lines, failed });
      return failed ? { ok: true } : (over.finish ?? { ok: true });
    },
  };
  return s;
}

const ask = (more: Partial<CardAsk> = {}): CardAsk => ({ me: member("parent"), child: MAYA, image: PHOTO, on: true, configured: true, today: TODAY, ...more });

test("the order: permission, size, start, cap, call, audit, finish", async () => {
  const s = stub();
  const r = await runCardRead(ask(), s.deps);
  assert.equal(r.ok, true);
  assert.deepEqual(s.calls, [`start:${MAYA}`, "allowance", "read:image/jpeg:4000", "audit", `book:${MAYA}`, "finish"]);
  assert.equal(s.finished.length, 1);
  assert.equal(s.finished[0].failed, false);
  const lines = s.finished[0].lines as { schedule_id: string | null; state: string }[];
  assert.deepEqual(lines.map((l) => [l.schedule_id, l.state]), [["hexa_1", "clear"], ["pcv_1", "clear"]]);
  // The answer names the reading and nothing it says: no dose, no line.
  assert.deepEqual(r, { ok: true, id: "read-1", lines: 2, birth_differs: false, card_birth: null });
  // The audit keeps a count, never the card's words.
  assert.equal(s.audits[0].answer, "read 2 lines");
  assert.doesNotMatch(JSON.stringify(s.audits), /Hexyon|Prevenar|Clinic|B1|15\/03/);
});

test("refused before anything is asked: switch off, no model, not allowed, a pet, a child of another home", async () => {
  const cases: [Partial<CardAsk>, string][] = [
    [{ on: false }, "off"],
    [{ configured: false }, "not_configured"],
    [{ me: member("sitter") }, "not_allowed"],
    [{ me: member("home_carer") }, "not_allowed"],
    [{ me: member("parent", { preview: true }) }, "not_allowed"],
    [{ child: REX }, "not_found"],
    [{ child: OTHER }, "not_found"],
    // Permission comes before size: a sitter's huge photo is refused as not allowed.
    [{ me: member("sitter"), image: `data:image/jpeg;base64,${"A".repeat(CARD_MAX_CHARS + 1)}` }, "not_allowed"],
  ];
  for (const [more, error] of cases) {
    const s = stub();
    const r = await runCardRead(ask(more), s.deps);
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.error, error, JSON.stringify(Object.keys(more)));
    assert.deepEqual(s.calls, [], `${error}: nothing started, nothing booked`);
  }
  const s = stub();
  const r = await runCardRead(ask({ me: member("sitter") }), s.deps);
  assert.equal(!r.ok && r.message, CARD_WORDS.notAllowed);
});

test("a pet subject is refused, and so would its start be", async () => {
  const s = stub();
  const r = await runCardRead(ask({ child: REX }), s.deps);
  assert.deepEqual(r, { ok: false, error: "not_found", message: CARD_WORDS.notChild });
  assert.deepEqual(s.calls, []);
});

test("the family carer reads a card as a parent does", async () => {
  const s = stub();
  assert.equal((await runCardRead(ask({ me: member("family_carer") }), s.deps)).ok, true);
});

test("the photo: only a JPEG, PNG or WebP, at most 3,000,000 characters; nothing booked", async () => {
  for (const [image, error] of [
    ["data:image/gif;base64,AAAA", "bad_request"],
    ["data:text/html;base64,AAAA", "bad_request"],
    ["data:image/jpeg;base64,<script>", "bad_request"],
    [`data:image/jpeg;base64,${"A".repeat(CARD_MAX_CHARS + 1)}`, "too_big"],
  ] as const) {
    const s = stub();
    const r = await runCardRead(ask({ image }), s.deps);
    assert.equal(!r.ok && r.error, error);
    assert.deepEqual(s.calls, []);
  }
  const s = stub();
  assert.equal((await runCardRead(ask({ image: `data:image/png;base64,${"A".repeat(CARD_MAX_CHARS)}` }), s.deps)).ok, true);
});

test("a refused start (busy, the day's 8, not allowed) books no turn and finishes nothing", async () => {
  for (const err of [
    { ok: false, error: "busy", message: "This card is already being read. Wait a moment." },
    { ok: false, error: "card_limit", message: "This home has read 8 card pages today. It starts again at midnight." },
    { ok: false, error: "not_allowed", message: "Only parents and family carers can read a card into the book." },
  ] as RpcError[]) {
    const s = stub({ start: err });
    const r = await runCardRead(ask(), s.deps);
    assert.deepEqual(r, err);
    assert.deepEqual(s.calls, [`start:${MAYA}`], `${err.error}: only the start`);
  }
});

test("the cap refuses: no call, the row finished as failed (it counts once against the day's 8)", async () => {
  const cap: RpcError = { ok: false, error: "limit", message: "The helper is resting until midnight. Everything else in the app works as usual." };
  const s = stub({ allowance: cap });
  const r = await runCardRead(ask(), s.deps);
  assert.deepEqual(r, cap, "the allowance's own sentence, unchanged");
  assert.deepEqual(s.calls, [`start:${MAYA}`, "allowance", "finish:failed"]);
  assert.deepEqual(s.finished, [{ id: "read-1", lines: null, failed: true }]);
});

test("every failure after the start finishes the row as failed, once", async () => {
  const usage = { model: "stub-model", input_tokens: 1, output_tokens: 1, ms: 1 };
  const cases: [Parameters<typeof stub>[0], string, string[]][] = [
    [{ read: new Error("socket hang up") }, "failed", ["audit"]],
    [{ read: { reading: null, refusal: false, usage } }, "unreadable", ["audit"]],
    [{ read: { reading: PAGE, refusal: true, usage } }, "unreadable", ["audit"]],
    [{ read: { reading: { ...PAGE, is_vaccine_card: "no" }, refusal: false, usage } }, "not_card", ["audit"]],
    [{ read: { reading: { ...PAGE, lines: [row("Next visit", "hexavalent", "01/06/2026", { date_is: "next_appointment" })] }, refusal: false, usage } }, "unreadable", ["audit", `book:${MAYA}`]],
    [{ book: null }, "failed", ["audit", `book:${MAYA}`]],
    [{ finish: { ok: false, error: "bad_input", message: "The reading could not be kept: too long." } }, "bad_input", ["audit", `book:${MAYA}`, "finish"]],
  ];
  for (const [over, error, middle] of cases) {
    const s = stub(over);
    const r = await runCardRead(ask(), s.deps);
    assert.equal(!r.ok && r.error, error);
    const read = s.calls.find((c) => c.startsWith("read:"));
    assert.deepEqual(s.calls, [`start:${MAYA}`, "allowance", read, ...middle, "finish:failed"], error);
    assert.equal(s.calls.filter((c) => c.startsWith("read:")).length, 1, "exactly one model call");
    assert.equal(s.finished.filter((f) => f.failed).length, 1);
  }
  const unread = stub({ read: { reading: null, refusal: false, usage } });
  const r = await runCardRead(ask(), unread.deps);
  assert.equal(!r.ok && r.message, CARD_WORDS.unreadable);
  assert.equal(unread.audits[0].answer, "could not read");
  const notCard = stub({ read: { reading: { ...PAGE, is_vaccine_card: "no" }, refusal: false, usage } });
  assert.equal(((await runCardRead(ask(), notCard.deps)) as RpcError).message, "That does not look like a vaccine card. This used one turn.");
});

test("a model error gives the parent a sentence, never the raw error", async () => {
  const e = new Error("The assistant is busy right now. Try again in a minute.");
  e.name = "CardModelError";
  const r = await runCardRead(ask(), stub({ read: e }).deps);
  assert.equal(!r.ok && r.message, e.message);
  const raw = await runCardRead(ask(), stub({ read: new Error('529 {"type":"error"}') }).deps);
  assert.equal(!raw.ok && raw.message, CARD_WORDS.failed);
});

test("the card's birth date: checked once, returned only when it differs, never stored", async () => {
  const s = stub({ read: { reading: { ...PAGE, birth_date_on_card: "2025-05-03" }, refusal: false, usage: { model: "m", input_tokens: 1, output_tokens: 1, ms: 1 } } });
  const r = await runCardRead(ask(), s.deps);
  assert.deepEqual(r, { ok: true, id: "read-1", lines: 2, birth_differs: true, card_birth: "2025-05-03" });
  assert.doesNotMatch(JSON.stringify(s.finished), /2025-05-03/);
});

test("more than 60 rows: the first 60 are kept", async () => {
  const many = Array.from({ length: 70 }, () => row("Flu", "flu", "01/02/2026"));
  const s = stub({ read: { reading: { ...PAGE, lines: many }, refusal: false, usage: { model: "m", input_tokens: 1, output_tokens: 1, ms: 1 } } });
  const r = await runCardRead(ask(), s.deps);
  assert.equal(r.ok && r.lines, 60);
});

// --- The switch -------------------------------------------------------------------------------

test("VACCINE_CARD: unset is the platform home only, all is every home, off is none", () => {
  for (const v of [undefined, "", " ", "1", "yes", "platform"]) {
    assert.equal(cardReadingOn({ VACCINE_CARD: v }, true), true, String(v));
    assert.equal(cardReadingOn({ VACCINE_CARD: v }, false), false, String(v));
  }
  assert.equal(cardReadingOn({ VACCINE_CARD: "all" }, false), true);
  assert.equal(cardReadingOn({ VACCINE_CARD: " ALL " }, true), true);
  for (const v of ["off", "OFF", "0", "false", "no"]) {
    assert.equal(cardReadingOn({ VACCINE_CARD: v }, true), false, v);
    assert.equal(cardReadingOn({ VACCINE_CARD: v }, false), false, v);
  }
  // The helper off for other homes takes the card with it, but never the platform home's.
  assert.equal(cardReadingOn({ VACCINE_CARD: "all", ASSISTANT_OTHER_HOMES: "off" }, false), false);
  assert.equal(cardReadingOn({ VACCINE_CARD: "all", ASSISTANT_OTHER_HOMES: "off" }, true), true);
});

// --- The one call, as written ----------------------------------------------------------------

const ROOT = join(import.meta.dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

test("the reader makes one call: no retry, no fallback, low effort, its own limits", () => {
  const src = read("lib/vaccines/card-read.ts");
  assert.equal((src.match(/\.messages\.(create|stream|parse)\(/g) ?? []).length, 1);
  assert.match(src, /anthropicOptions\(\{ maxRetries: 0, timeout: 100_000 \}\)/);
  assert.doesNotMatch(src, /fallbacks|betas:/);
  assert.match(src, /effort: "low"/);
  assert.match(src, /max_tokens: 6000,/);
  assert.match(src, /pickModel\(\{ kind: "vaccine_card" \}\)/);
  assert.match(src, /p_kind: "vaccine_card", p_question: "read vaccine card page"/);
  const route = read("app/api/vaccines/card/route.ts");
  assert.match(route, /export const maxDuration = 120;/);
  assert.match(route, /sameOrigin\(/);
});

test("the reader's sentences speak of the reading only, never of timing", () => {
  for (const s of Object.values(CARD_WORDS)) assert.doesNotMatch(s, /\b(late|overdue|catch|should|must)\b/i, s);
  const screen = read("components/VaccineCard.tsx");
  for (const s of screen.match(/>[^<>{}]*[A-Za-z][^<>{}]*</g) ?? []) assert.doesNotMatch(s, /\b(late|overdue|catch|should|must)\b/i, s);
});

test("nothing on the card screens writes markup from a string", () => {
  for (const p of ["components/VaccineCard.tsx", "app/(app)/baby/vaccines/card/page.tsx", "lib/vaccines/card-steps.ts"]) {
    assert.doesNotMatch(read(p), /dangerouslySetInnerHTML|innerHTML/, p);
  }
});
