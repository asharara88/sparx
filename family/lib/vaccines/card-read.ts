import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Me, RpcError, VaccinesData } from "@/lib/types";
import { todayYmd } from "@/lib/time";
import { pickModel, routeUsage } from "@/lib/assistant/run";
import { checkAllowance } from "@/lib/assistant/allowance";
import { anthropicOptions, friendlyModelError, modelConfigured } from "@/lib/server/anthropic";
import { CARD_KINDS, type CardReading, type ProposalLine } from "@/lib/vaccines/card-match";
import { runCardRead, type CardModelAnswer, type CardResult, type Started } from "@/lib/vaccines/card-flow";
import { cardReadingOn } from "@/lib/vaccines/card-switch";

/**
 * Read one page of a child's vaccine card: the wiring of card-flow.ts to the database and the
 * model. The photo is sent once and dropped: it is never stored, logged or audited. The model only
 * transcribes; card-match.ts decides which line of the book each row is.
 */

const Line = z.object({
  as_written: z.string().describe("The vaccine words exactly as on the card, brand included. Never a person's name or an ID number."),
  kind: z.enum(CARD_KINDS).describe("The vaccine family: hexavalent (6-in-1), pentavalent (5-in-1, DTaP-IPV-Hib), dtap_ipv (4-in-1), dtap, hib, ipv, opv (oral polio), hepb, bcg, pcv (pneumococcal), rota, mmr, varicella, mmrv, hepa, menacwy, menb, flu, hpv, tdap, or other"),
  dose_number: z.number().nullable().describe("The dose number written on the card for this row, or null when none is written"),
  date_as_written: z.string().describe("The date exactly as written on the card, digits and separators as they are; empty when there is none"),
  date_iso: z.string().nullable().describe("The same date as YYYY-MM-DD, day first unless the card shows otherwise; null when it cannot be seen"),
  calendar: z.enum(["gregorian", "hijri", "unclear"]),
  date_is: z.enum(["given", "next_appointment", "unclear"]).describe("given: the day the dose was given; next_appointment: a date for the next visit"),
  place: z.string().nullable().describe("The clinic or place written for this row, or null"),
  batch: z.string().nullable().describe("The batch or lot number written for this row, or null"),
  confidence: z.enum(["high", "low"]).describe("low when the writing is unclear"),
});

const CardSchema = z.object({
  is_vaccine_card: z.enum(["yes", "no", "unclear"]),
  birth_date_on_card: z.string().nullable().describe("The child's birth date printed on the page as YYYY-MM-DD, or null"),
  lines: z.array(Line).describe("One item per vaccine row on the page, in the card's order"),
});

const SYSTEM =
  "You transcribe one page of a child's vaccination card for the child's family. Transcribe only: do not judge, advise or comment on timing. " +
  "One line per vaccine row on the page, in order. Dates are day first unless the card clearly shows otherwise. Arabic-Indic digits are digits. " +
  "Never guess a date you cannot see: return null for date_iso and low confidence. A date for the next visit or appointment is not a date given: mark it next_appointment. " +
  "Do not return anyone's name, ID or file number in any field. If the page is not a vaccination record, say so in is_vaccine_card and return no lines.";

let _client: Anthropic | null = null;
function client(): Anthropic {
  // One tap is one billed request: no retry here, and no fallback on the call below.
  if (!_client) _client = new Anthropic(anthropicOptions({ maxRetries: 0, timeout: 100_000 }));
  return _client;
}

/** The one model call. Throws an Error named CardModelError with a sentence a parent can read. */
async function readPage(mediaType: "image/jpeg" | "image/png" | "image/webp", data: string): Promise<CardModelAnswer> {
  const route = pickModel({ kind: "vaccine_card" });
  const t0 = Date.now();
  let res;
  try {
    res = await client().beta.messages.parse({
      model: route.model,
      max_tokens: 6000,
      output_config: { effort: "low", format: betaZodOutputFormat(CardSchema) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data } },
            { type: "text", text: "Transcribe this vaccine card page." },
          ],
        },
      ],
    });
  } catch (e) {
    const err = new Error(friendlyModelError(e).message);
    err.name = "CardModelError";
    throw err;
  }
  return {
    reading: (res.parsed_output as CardReading | null) ?? null,
    refusal: res.stop_reason === "refusal",
    usage: { ...routeUsage(route), model: res.model || route.model, input_tokens: res.usage.input_tokens, output_tokens: res.usage.output_tokens, ms: Date.now() - t0 },
  };
}

export async function readCardPage(supabase: SupabaseClient, me: Me, child: string, image: string): Promise<CardResult> {
  return runCardRead(
    {
      me,
      child,
      image,
      on: cardReadingOn(process.env, !!me.platform),
      configured: modelConfigured(),
      today: todayYmd(me.household.timezone),
    },
    {
      async start(subjectId) {
        const { data, error } = await supabase.rpc("vaccine_card_read_start", { p_subject_id: subjectId });
        if (error || !data) return { ok: false, error: "failed", message: "The reading could not start. Try again." };
        return data as Started;
      },
      allowance: () => checkAllowance(supabase, me),
      read: readPage,
      async audit(answer, usage) {
        await supabase.rpc("assistant_audit", { p_kind: "vaccine_card", p_question: "read vaccine card page", p_answer: answer, p_usage: usage });
      },
      async book(subjectId) {
        const { data, error } = await supabase.rpc("vaccines_list", { p_subject_id: subjectId });
        const v = data as VaccinesData | RpcError | null;
        return error || !v || !v.ok ? null : v.items;
      },
      async finish(id, lines: ProposalLine[] | null, failed) {
        const { data, error } = await supabase.rpc("vaccine_card_read_finish", { p_id: id, p_lines: lines ?? [], p_failed: failed });
        if (error || !data) return { ok: false, error: "failed", message: "The reading could not be kept. Try again." };
        return data as { ok: true } | RpcError;
      },
    },
  );
}
