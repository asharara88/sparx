import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Me } from "@/lib/types";
import { fmtDate } from "@/lib/time";
import { PageHeader } from "@/components/PageHeader";
import { PhotosAdmin } from "@/components/PhotosAdmin";
import { meOnce } from "@/lib/server/me";
import { consentCurrent, consentOn } from "@/lib/photo-consent";
import { exportParts } from "@/lib/photo-export";

export const dynamic = "force-dynamic";

/** A parent's page for the home's photos on the log: download them all, delete them all, the consent. */
export default async function PhotosPage() {
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me | null;
  if (!me?.ok || me.role.id !== "admin") redirect("/");
  const on = consentOn(process.env.PHOTO_CONSENT);
  const [{ data: all }, { data: consentData }] = await Promise.all([supabase.rpc("photos_all"), on ? supabase.rpc("photo_consent") : Promise.resolve({ data: null })]);
  const count = ((all as { ok?: boolean; photos?: unknown[] } | null)?.photos ?? []).length;
  const consent = (consentData as { consent?: { accepted_at: string; version: number; by_name: string | null } | null } | null)?.consent ?? null;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/members" title="Photos" />
      <PhotosAdmin
        count={count}
        parts={exportParts(count)}
        consentOn={on}
        agreed={consentCurrent(consent)}
        agreedLine={consent ? `${consent.by_name ?? "A parent"} agreed on ${fmtDate(consent.accepted_at, me.household.timezone)}.` : null}
        readOnly={!!me.preview}
      />
    </div>
  );
}
