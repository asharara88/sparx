import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { CHILD_COOKIE, withShown } from "@/lib/child-cookie";

/**
 * me(), asked once per request: the (app) layout and the page both need it, and each
 * question to the database is a round trip. React's cache shares the one answer.
 * In a home with two or more children it also carries `shown`, the child this phone shows
 * (lib/child-cookie.ts, read from the cookie: no database call). With one child the answer is
 * me()'s own, untouched. Callers that ask rpc("me") themselves never see `shown`.
 */
export const meOnce = cache(async () => {
  const supabase = await createClient();
  const res = await supabase.rpc("me");
  if (((res.data as { subjects?: unknown[] } | null)?.subjects?.length ?? 0) < 2) return res;
  const data = withShown(res.data, (await cookies()).get(CHILD_COOKIE)?.value);
  return data === res.data ? res : { ...res, data };
});
