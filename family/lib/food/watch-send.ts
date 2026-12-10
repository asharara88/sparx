import { supabaseBrowser } from "@/lib/supabase/client";
import { sendOnce, type PendingSign, type SendResult } from "./watch-pending";

/**
 * Sending a sign of the new-food watch from the phone. Apart from components/WatchSheet.tsx so
 * Home's WatchPending can send kept signs without loading the whole sheet (speed budget).
 */

type Result = { ok?: boolean; error?: string; message?: string; noted?: boolean } | null;

async function sendNow(p: PendingSign): Promise<SendResult> {
  try {
    const { data, error } = await supabaseBrowser().rpc("subject_food_watch_mark", { p_subject_id: p.subjectId, p_meal_id: p.mealId, p_what: "sign", p_value: p.value, p_note: p.short, p_at: p.at });
    if (error) return "offline";
    return (data as Result)?.ok ? "ok" : "refused";
  } catch {
    return "offline";
  }
}

/**
 * Send a sign kept on the phone, with the moment it was first tapped, once however many screens
 * ask (lib/food/watch-pending.ts `sendOnce`). `ok`: saved and dropped; `refused`: the database
 * said no (kept until the person closes the notice); `offline`: try again later.
 */
export const sendPending = (p: PendingSign) => sendOnce(p, sendNow);
