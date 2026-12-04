import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Me } from "@/lib/types";
import type { SelfItem } from "@/lib/for-you";
import { ForYou } from "@/components/ForYou";
import { PageHeader } from "@/components/PageHeader";
import { meOnce } from "@/lib/server/me";

export const dynamic = "force-dynamic";

/**
 * For you (DESIGN.md, "For you"; migration 7080): a member's few small things for herself,
 * ticked on the days she does them. One question: what is for me today? Hers alone: while an
 * admin views the app as her, the database answers no list at all, and the screen says so
 * rather than showing an empty one.
 */
export default async function ForYouPage() {
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me | null;
  if (!me?.ok) redirect("/login");
  const { data } = await supabase.rpc("me_self");
  const res = data as { ok?: boolean; items?: SelfItem[] | null } | null;
  const items = res?.ok ? (res.items ?? null) : null;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/me" title="For you" subtitle="Small things that are yours. Tick one on a day you do it." />
      {items ? (
        <ForYou initial={items} />
      ) : (
        <p className="card muted">{me.preview ? `This is ${me.member.display_name}'s own list. It is not shown while you view the app as someone else.` : "Could not open your list. Try again in a moment."}</p>
      )}
    </div>
  );
}
