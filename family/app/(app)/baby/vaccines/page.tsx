import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { childPronouns, childProp } from "@/lib/names";
import type { HomeSummary, Me, RpcError, VaccinesData } from "@/lib/types";
import { can } from "@/lib/types";
import { PageHeader } from "@/components/PageHeader";
import { VaccineBook } from "@/components/VaccineBook";
import { meOnce } from "@/lib/server/me";
import { modelConfigured } from "@/lib/server/anthropic";
import { cardReadingOn } from "@/lib/vaccines/card-switch";
import { homeSummary } from "@/lib/server/child";

export const dynamic = "force-dynamic";

export default async function VaccinesPage() {
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me;
  if (!can(me, "lana", "view")) redirect("/");
  const { data: sumData } = await homeSummary(supabase, me);
  const summary = sumData as HomeSummary | RpcError;
  if (!summary.ok) redirect("/");
  // Reading the card (docs/DESIGN.md, "The vaccine card"): only where VACCINE_CARD is on for this
  // home, and for those who can undo a dose. Anywhere else nothing more is asked and nothing shows.
  const reading = cardReadingOn(process.env, !!me.platform) && modelConfigured() && !me.preview && can(me, "lana", "edit");
  const [{ data }, open] = await Promise.all([
    supabase.rpc("vaccines_list", { p_subject_id: summary.subject.id }),
    reading ? supabase.rpc("vaccine_card_reads_open", { p_subject_id: summary.subject.id }) : Promise.resolve(null),
  ]);
  const vax = data as VaccinesData | RpcError;
  const openId = (open?.data as { ok: boolean; id?: string | null } | null)?.id ?? null;
  const action = reading ? (
    <Link href={openId ? `/baby/vaccines/card?read=${openId}` : `/baby/vaccines/card?child=${summary.subject.id}`} className="btn text-sm">
      {openId ? "Finish checking the card" : "Read the card"}
    </Link>
  ) : undefined;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/baby?tab=about" title="Vaccines" subtitle={`Dated from ${childPronouns(me).their} birthday.`} action={action} />
      {vax.ok ? (
        <VaccineBook subjectId={summary.subject.id} name={summary.subject.name} {...childProp(me, summary.subject.name)} data={vax} timezone={me.household.timezone} canAdd={can(me, "lana", "add")} canEdit={can(me, "lana", "edit")} />
      ) : (
        <p className="card">{"message" in vax ? vax.message : "Could not load."}</p>
      )}
    </div>
  );
}
