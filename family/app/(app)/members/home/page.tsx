import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Me } from "@/lib/types";
import { can } from "@/lib/types";
import { HouseholdForm } from "@/components/HouseholdForm";
import { DeleteHome } from "@/components/DeleteHome";
import { PageHeader } from "@/components/PageHeader";
import { Icon } from "@/components/Icon";
import { meOnce } from "@/lib/server/me";

export const dynamic = "force-dynamic";

/**
 * The home's own settings (name, milk goal, notes for the helper) and deleting it: rarely needed,
 * so off the Members list. The first home's admins also reach Start codes from here (migration 7101).
 */
export default async function HomeSettingsPage() {
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me | null;
  if (!me?.ok || !can(me, "members", "edit")) redirect("/");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/members" title="Home settings" />
      {/* First, where the helper's button never sits (it sits low on the right, over a row's arrow). */}
      {me.platform && me.role.id === "admin" && !me.preview && (
        <nav aria-label="Start codes" className="card flex flex-col p-0">
          <Link prefetch={false} href="/members/home/codes" className="row row-link px-4">
            <Icon name="key" size={20} className="shrink-0 text-[var(--accent)]" />
            <span className="min-w-0 flex-1 truncate font-medium">Start codes</span>
            <Icon name="forward" size={18} className="muted shrink-0" />
          </Link>
        </nav>
      )}
      <HouseholdForm household={me.household} />
      {me.role.id === "admin" && !me.preview && <DeleteHome household={me.household} platform={me.platform === true} />}
    </div>
  );
}
