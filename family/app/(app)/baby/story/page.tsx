import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { HomeSummary, Me, RpcError } from "@/lib/types";
import { can } from "@/lib/types";
import { todayYmd } from "@/lib/time";
import { currentMonth } from "@/lib/story";
import { meOnce } from "@/lib/server/me";
import { homeSummary } from "@/lib/server/child";
import { firstChild } from "@/lib/names";

export const dynamic = "force-dynamic";

/** The story index opens on the latest finished month, or the first month while it runs. */
export default async function StoryIndex() {
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me;
  if (!can(me, "lana", "view")) redirect("/");
  // The story is the first child's in this version: another child on screen goes back to About.
  if (me.shown && me.shown !== firstChild(me)?.id) redirect("/baby?tab=about");
  const { data: sumData } = await homeSummary(supabase, me);
  const summary = sumData as HomeSummary | RpcError;
  if (!summary.ok || !summary.subject.birth_date) redirect("/baby");
  const m = currentMonth(summary.subject.birth_date, todayYmd(me.household.timezone));
  redirect(`/baby/story/${Math.max(1, m - 1)}`);
}
