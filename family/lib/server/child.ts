import type { SupabaseClient } from "@supabase/supabase-js";
import type { Me } from "@/lib/types";

/**
 * home_summary for the child this phone shows. With one child (no `shown`) it is today's call,
 * byte for byte, with no argument; with two or more it names the child by id
 * (lib/child-cookie.ts chose it from this home's children). Every page that draws a child goes
 * through here (lib/no-first-child.test.ts keeps a bare call out). Not a "use client" file:
 * server pages call it while rendering.
 */
export function homeSummary(supabase: SupabaseClient, me: Pick<Me, "shown"> | null | undefined) {
  return me?.shown ? supabase.rpc("home_summary", { p_subject_id: me.shown }) : supabase.rpc("home_summary");
}
