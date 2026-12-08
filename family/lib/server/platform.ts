import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The first home's id, as the database stores it (private.platform, migration 7097), asked
 * with the service role (the only role that may). Null when the database does not answer, as
 * one older than that migration cannot.
 */
export async function platformHomeId(db: SupabaseClient): Promise<string | null> {
  const { data, error } = await db.rpc("platform_home_id");
  return !error && typeof data === "string" && data ? data : null;
}
