import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Me } from "@/lib/types";
import { PageHeader } from "@/components/PageHeader";
import { StartCodes } from "@/components/StartCodes";
import { meOnce } from "@/lib/server/me";
import { codeLine, type StartCodeRow } from "@/lib/start-code";

export const dynamic = "force-dynamic";

/**
 * Start codes (migration 7101): which families may start a home on elnunu. Only an admin of the
 * first home, in that home, not viewing as someone else; anyone else goes back to Home settings
 * (the database refuses them too). One call after me: the list.
 */
export default async function StartCodesPage() {
  const { data: meData } = await meOnce();
  const me = meData as Me | null;
  if (!me?.ok || !me.platform || me.role.id !== "admin" || me.preview) redirect("/members/home");
  const supabase = await createClient();
  const { data } = await supabase.rpc("start_code_list");
  const res = data as { ok: boolean; codes?: StartCodeRow[] } | null;
  const rows = (res?.ok ? (res.codes ?? []) : []).map((c) => ({ id: c.id, line: codeLine(c, me.household.timezone), open: c.state === "open" }));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/members/home" title="Start codes" />
      <StartCodes rows={rows} />
    </div>
  );
}
