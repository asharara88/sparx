/**
 * The vaccine card, step 1 of 3 on the server: one page in, one proposal row out. What
 * `POST /api/vaccines/card` does, with everything that talks to the world passed in, so the unit
 * test runs it with the model and the database stubbed (card-flow.test.ts).
 *
 * The order is the point, and the test holds it:
 *   1. the switch, the model set up, and the member's edit on this child (nothing asked yet);
 *   2. the photo: a JPEG, PNG or WebP of at most CARD_MAX_CHARS base64 characters;
 *   3. `vaccine_card_read_start`: refuses busy, the day's 8, or no permission; books nothing;
 *   4. the helper's daily allowance: a refusal closes the started row as failed (it still
 *      counts once against the day's 8, as every started read does), and spends no turn;
 *   5. exactly one model call (no retry, no fallback: card-read.ts);
 *   6. the audit row, which says "read N lines" or "could not read", never what the card says;
 *   7. the proposal (card-match.ts), then `vaccine_card_read_finish`; any failure after the
 *      start finishes the row as failed, so nothing is left "reading".
 * The answer holds the reading's id and the birth-date check. No dose is written here.
 *
 * Pure (no "@/" imports): the unit tests load it as it is.
 */
import type { Me, RpcError } from "../types.ts";
import { can } from "../types.ts";
import { birthDiffers, matchCard, type BookLine, type CardReading, type ProposalLine } from "./card-match.ts";

/** Under Vercel's request body limit (about 4.5 MB); a 1600 px JPEG is 0.4 to 0.7 million. */
export const CARD_MAX_CHARS = 3_000_000;
/** The most card rows kept from one page (the table holds 60). */
export const CARD_MAX_LINES = 60;

export const CARD_WORDS = {
  off: "Reading a card is not on for this home.",
  notConfigured: "Reading a card is not set up yet.",
  notAllowed: "Only parents and family carers can read a card into the book.",
  notChild: "That card is not one this home can read.",
  badPhoto: "That is not a photo we can read.",
  tooBig: "That photo is too big. Try again.",
  unreadable: "I could not read that page. Try closer, flat, in good light. Reading again uses another turn.",
  notCard: "That does not look like a vaccine card. This used one turn.",
  failed: "The page could not be read just now. Reading again uses another turn.",
} as const;

export interface CardUsage {
  model: string;
  input_tokens: number;
  output_tokens: number;
  ms: number;
  [k: string]: unknown;
}

export interface CardModelAnswer {
  /** The page as the model transcribed it, or null when it gave nothing usable. */
  reading: CardReading | null;
  refusal: boolean;
  usage: CardUsage;
}

export type Started = { ok: true; id: string; name: string; birth_date: string | null } | RpcError;

/** Everything the flow asks of the world. Each is called at most once per page. */
export interface CardDeps {
  start(subjectId: string): Promise<Started>;
  allowance(): Promise<{ ok: true } | RpcError>;
  read(mediaType: "image/jpeg" | "image/png" | "image/webp", base64: string): Promise<CardModelAnswer>;
  audit(answer: string, usage: Partial<CardUsage>): Promise<void>;
  /** The child's book as it is now (`vaccines_list(child).items`), or null when it could not be read. */
  book(subjectId: string): Promise<BookLine[] | null>;
  finish(id: string, lines: ProposalLine[] | null, failed: boolean): Promise<{ ok: true } | RpcError>;
}

export interface CardAsk {
  me: Me;
  child: string;
  image: string;
  /** cardReadingOn() for this home. */
  on: boolean;
  /** The model can be called at all (a key or federation). */
  configured: boolean;
  /** The home's today, YYYY-MM-DD. */
  today: string;
}

export type CardResult =
  | { ok: true; id: string; lines: number; birth_differs: boolean; card_birth: string | null }
  | RpcError;

const PHOTO = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

/** The child this member may read a card for: one of the home's children, with edit on its log. */
export function cardChild(me: Me, child: string): { ok: true; module: string; name: string } | RpcError {
  const s = (me.subjects ?? []).find((x) => x.id === child);
  // A pet (or anything that is not a child) has no vaccine book to read into.
  if (!s || s.kind !== "child") return { ok: false, error: "not_found", message: CARD_WORDS.notChild };
  if (me.preview || !can(me, s.module_id, "edit")) return { ok: false, error: "not_allowed", message: CARD_WORDS.notAllowed };
  return { ok: true, module: s.module_id, name: s.name };
}

/** The model's page, kept to what the matcher reads: at most CARD_MAX_LINES rows, the given dates and the rest. */
function trimmed(reading: CardReading): CardReading {
  return { ...reading, lines: (Array.isArray(reading.lines) ? reading.lines : []).slice(0, CARD_MAX_LINES) };
}

export async function runCardRead(ask: CardAsk, deps: CardDeps): Promise<CardResult> {
  // 1. Nothing is asked of the database or the model before these.
  if (!ask.on) return { ok: false, error: "off", message: CARD_WORDS.off };
  if (!ask.configured) return { ok: false, error: "not_configured", message: CARD_WORDS.notConfigured };
  const who = cardChild(ask.me, ask.child);
  if (!who.ok) return who;
  // 2. The photo.
  const m = PHOTO.exec(ask.image);
  if (!m) return { ok: false, error: "bad_request", message: CARD_WORDS.badPhoto };
  if (m[2].length > CARD_MAX_CHARS) return { ok: false, error: "too_big", message: CARD_WORDS.tooBig };
  // 3. The row, before any turn is booked.
  const started = await deps.start(ask.child);
  if (!started.ok) return started;
  const id = started.id;
  const fail = async (r: RpcError): Promise<RpcError> => {
    try {
      await deps.finish(id, null, true);
    } catch {
      /* the row gives up by itself after 3 minutes */
    }
    return r;
  };
  // 4. The day's helper turns.
  let allowed: { ok: true } | RpcError;
  try {
    allowed = await deps.allowance();
  } catch {
    allowed = { ok: true };
  }
  if (!allowed.ok) return fail(allowed);
  // 5. One call.
  let answer: CardModelAnswer;
  try {
    answer = await deps.read(m[1] as "image/jpeg" | "image/png" | "image/webp", m[2]);
  } catch (e) {
    await deps.audit("could not read", { ms: 0 }).catch(() => undefined);
    return fail({ ok: false, error: "failed", message: e instanceof Error && e.name === "CardModelError" ? e.message : CARD_WORDS.failed });
  }
  const reading = answer.reading && !answer.refusal ? trimmed(answer.reading) : null;
  // 6. What the audit keeps: a count, never the card's words.
  const usable = reading && reading.is_vaccine_card !== "no" ? reading.lines.length : 0;
  await deps.audit(usable > 0 ? `read ${usable} ${usable === 1 ? "line" : "lines"}` : "could not read", answer.usage).catch(() => undefined);
  if (!reading) return fail({ ok: false, error: "unreadable", message: CARD_WORDS.unreadable });
  if (reading.is_vaccine_card === "no") return fail({ ok: false, error: "not_card", message: CARD_WORDS.notCard });
  // 7. The proposal, against the book as it is now.
  let book: BookLine[] | null = null;
  try {
    book = await deps.book(ask.child);
  } catch {
    book = null;
  }
  if (!book) return fail({ ok: false, error: "failed", message: CARD_WORDS.failed });
  const lines = matchCard(reading, { birthDate: started.birth_date, today: ask.today, book });
  if (lines.length === 0) return fail({ ok: false, error: "unreadable", message: CARD_WORDS.unreadable });
  let done: { ok: true } | RpcError;
  try {
    done = await deps.finish(id, lines, false);
  } catch {
    done = { ok: false, error: "failed", message: CARD_WORDS.failed };
  }
  if (!done.ok) return fail(done);
  const cardBirth = reading.birth_date_on_card && /^\d{4}-\d{2}-\d{2}/.test(reading.birth_date_on_card) ? reading.birth_date_on_card.slice(0, 10) : null;
  return { ok: true, id, lines: lines.length, birth_differs: birthDiffers(cardBirth, started.birth_date), card_birth: birthDiffers(cardBirth, started.birth_date) ? cardBirth : null };
}
