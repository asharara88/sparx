import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Me } from "@/lib/types";
import { can } from "@/lib/types";
import { PageHeader } from "@/components/PageHeader";
import { ChildrenForm } from "@/components/ChildrenForm";
import { meOnce } from "@/lib/server/me";
import { kids } from "@/lib/names";
import { putAwayList } from "@/lib/children-form";
import { todayYmd } from "@/lib/time";

export const dynamic = "force-dynamic";

/**
 * The home's children, for its parents (Members, "Add a child"): the children in the one order,
 * a short form to add one, "Put away" behind the typed name (only with two or more), and the
 * put-away children with "Bring back" (migration 7099). Anyone else is sent back: to Members
 * if they may see it, else Home. Nothing is ever deleted here.
 */
export default async function ChildrenPage() {
  const { data: meData } = await meOnce();
  const me = meData as Me | null;
  if (!me?.ok) redirect("/");
  if (me.role.id !== "admin" || me.preview) redirect(can(me, "members", "edit") ? "/members" : "/");
  const supabase = await createClient();
  const { data } = await supabase.rpc("subjects_archived");
  const active = kids(me).map((c) => ({ id: c.id, name: c.name, birth_date: c.birth_date, sex: c.sex }));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/members" title="Children" />
      <ChildrenForm active={active} putAway={putAwayList(data)} today={todayYmd(me.household.timezone)} />
    </div>
  );
}
