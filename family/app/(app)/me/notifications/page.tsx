import { NotificationsToggle } from "@/components/NotificationsToggle";
import { PageHeader } from "@/components/PageHeader";
import { StretchNoticesSwitch } from "@/components/StretchNoticesSwitch";
import { meOnce } from "@/lib/server/me";
import { headsUpOn, noticesWanted } from "@/lib/stretch-heads-up";
import type { Me } from "@/lib/types";

/** Notifications on this phone; for a parent where What to Expect is on, her own stretch switch. */
export default async function NotificationsPage() {
  const { data } = await meOnce();
  const me = data as Me | null;
  const stretch = !!me?.member && me.role?.id === "admin" && !me.preview && headsUpOn(process.env, !!me.platform);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/me" title="Notifications" subtitle="The morning brief at 7, things to approve, a reminder before an appointment, the next nap." />
      <NotificationsToggle />
      {stretch && <StretchNoticesSwitch on={noticesWanted(me!.member)} />}
    </div>
  );
}
