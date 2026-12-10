import { redirect } from "next/navigation";
import type { Me } from "@/lib/types";
import { can } from "@/lib/types";
import { todayYmd } from "@/lib/time";
import { currentMonth, storyChild } from "@/lib/story";
import { headsUpOn } from "@/lib/stretch-heads-up";
import { meOnce } from "@/lib/server/me";

export const dynamic = "force-dynamic";

/** The story index opens on the latest finished month, or the first month while it runs. */
export default async function StoryIndex({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  const { data: meData } = await meOnce();
  const me = meData as Me;
  if (!can(me, "lana", "view")) redirect("/");
  // The child on screen's stories; with What to Expect off (step 5), the first child's only.
  const s = storyChild(me, (await searchParams).child ?? null, headsUpOn(process.env, !!me.platform));
  if (!s) redirect("/baby?tab=about");
  if (!s.birth_date) redirect("/baby");
  const m = currentMonth(s.birth_date, todayYmd(me.household.timezone));
  redirect(`/baby/story/${Math.max(1, m - 1)}${(await searchParams).child ? `?child=${s.id}` : ""}`);
}
