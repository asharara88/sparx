import { Wordmark } from "@/components/Brand";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { HomeListing, Me, Presence, PresenceState } from "@/lib/types";
import { WEEKDAYS, can } from "@/lib/types";
import { SignOutForm } from "@/components/SignOutForm";
import { Icon, type IconName } from "@/components/Icon";
import { AvatarUpload } from "@/components/AvatarUpload";
import type { Tint } from "@/components/Fold";
import { meOnce } from "@/lib/server/me";
import { todayYmd } from "@/lib/time";

export const dynamic = "force-dynamic";

const LANG_NAME = { en: "English", ar: "العربية", ru: "Русский" } as const;

/** A feature's tint, or "plain" for a row that belongs to no feature (the audit log). */
type RowTint = Tint | "plain";
const discClass = (t: RowTint) => (t === "plain" ? "icon-disc size-8 shrink-0 bg-[var(--card-2)] text-[var(--muted)]" : `icon-disc size-8 shrink-0 tint-${t}`);

/**
 * More: you, then one grouped list (the family's screens, the helper, your settings). Each
 * row opens its own page, so nothing here is a form or a paragraph of how-to.
 */
export default async function MePage() {
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me | null;
  if (!me?.ok) redirect("/");
  const [{ data: states }, { data: history }, { data: homesData }] = await Promise.all([
    supabase.from("presence_states").select("*").order("sort"),
    supabase.from("presence").select("*").eq("member_id", me.member.id).order("starts_on", { ascending: false }).limit(5),
    supabase.rpc("my_homes"),
  ]);
  const homes = (homesData as HomeListing[] | null) ?? [];
  // Where you are today: the stay in force in the home's today, not a later one or one that has ended.
  const today = todayYmd(me.household.timezone);
  const here = ((history as Presence[] | null) ?? []).find((p) => p.starts_on <= today && (!p.ends_on || p.ends_on >= today));
  const hereLabel = ((states as PresenceState[] | null) ?? []).find((s) => s.id === here?.state_id)?.label ?? "Not set";

  // One grouped list (DESIGN.md, "What lives where"): the family's screens, the helper, you.
  // Chat and Calendar are tabs for someone without the child's log (Nav.tsx), so not here too.
  const staff = !can(me, "lana", "view");
  const groups: { title: string; rows: { href: string; icon: IconName; label: string; tint: RowTint; show: boolean }[] }[] = [
    {
      title: "Family",
      rows: [
        // Calendar first (Mido, 5 December): it was the fourth row and hard to find. It is also Home's round button.
        { href: "/calendar", icon: "calendar", label: "Calendar", tint: "cal", show: can(me, "calendar", "view") && !staff },
        { href: "/achievements", icon: "star", label: "Achievements", tint: "pump", show: can(me, "lana", "view") },
        { href: "/chat", icon: "chat", label: "Chat", tint: "guide", show: can(me, "chat", "view") && !staff },
        { href: "/members", icon: "users", label: "Members", tint: "house", show: can(me, "members", "edit") },
        { href: "/notes", icon: "note", label: "Notes", tint: "notes", show: can(me, "notes", "view") },
        { href: "/audit", icon: "history", label: "Audit log", tint: "plain", show: can(me, "audit", "view") },
      ],
    },
    {
      title: "The helper",
      rows: [
        { href: "/ask", icon: "sparkles", label: "Ask", tint: "guide", show: can(me, "assistant", "view") },
        { href: "/ask/memory", icon: "list", label: "What it remembers", tint: "guide", show: can(me, "assistant", "view") },
        { href: "/ask/skills", icon: "clipboard", label: "What it can do", tint: "guide", show: can(me, "assistant", "edit") },
      ],
    },
  ];
  const settings: { href: string; icon: IconName; label: string; hint?: string | null }[] = [
    // Her own list (DESIGN.md, "For you"): first, because it is the one row here that is not a
    // setting. Not while viewing as someone else: it is theirs, and the database would not answer.
    ...(!me.preview ? [{ href: "/me/you", icon: "heart" as IconName, label: "For you" }] : []),
    { href: "/me/display", icon: "globe", label: "Display", hint: LANG_NAME[(me.member.lang ?? "en") as keyof typeof LANG_NAME] },
    { href: "/me/notifications", icon: "bell", label: "Notifications" },
    { href: "/me/presence", icon: "pin", label: "Where you are", hint: hereLabel },
    ...(!me.preview ? [{ href: "/me/homes", icon: "home" as IconName, label: "Your homes", hint: `${homes.length || 1}` }] : []),
    { href: "/me/install", icon: "plus", label: "Add to your phone" },
    { href: "/me/password", icon: "key", label: "Password" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <header className="page-header page-header-large flex items-center gap-3">
        <AvatarUpload name={me.member.display_name} path={me.member.photo_path} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="page-title">{me.member.display_name}</h1>
          <p className="muted truncate text-sm">{me.role.label}</p>
          {/* The only place a carer sees her own days: on a line of their own, so they are never cut. */}
          {me.work_days.length > 0 && (
            <p className="muted text-sm">Works {[1, 2, 3, 4, 5, 6, 0].filter((d) => me.work_days.includes(d)).map((d) => WEEKDAYS[d]).join(", ")}</p>
          )}
        </div>
      </header>

      {groups.map((g) =>
        g.rows.some((r) => r.show) ? (
          <section key={g.title} className="flex flex-col gap-2">
            <h2 className="section-title">{g.title}</h2>
            <nav aria-label={g.title} className="card flex flex-col p-0">
              {g.rows
                .filter((r) => r.show)
                .map((r) => (
                  <Link prefetch={false} key={r.href} href={r.href} className="row row-link px-4">
                    <span className={discClass(r.tint)}>
                      <Icon name={r.icon} size={17} />
                    </span>
                    <span className="flex-1 font-medium">{r.label}</span>
                    <Icon name="forward" size={18} className="muted" />
                  </Link>
                ))}
            </nav>
          </section>
        ) : null,
      )}

      <h2 className="section-title">You</h2>
      <nav aria-label="Settings" className="card flex flex-col p-0">
        {settings.map((r) => (
          <Link prefetch={false} key={r.href} href={r.href} className="row row-link px-4">
            <span className="flex w-8 shrink-0 justify-center text-[var(--accent)]">
              <Icon name={r.icon} size={20} />
            </span>
            {/* The label stays on one line; the grey value beside it is cut first. */}
            <span className="flex-1 whitespace-nowrap font-medium">{r.label}</span>
            {r.hint && <span className="muted min-w-0 truncate text-sm">{r.hint}</span>}
            <Icon name="forward" size={18} className="muted" />
          </Link>
        ))}
        {/* Sign out is the last row of You, not a button of its own under the list (25 November: the screen read 9 blocks). */}
        <SignOutForm className="row p-0">
          <button type="submit" className="row-link flex min-h-[48px] w-full items-center gap-3 px-4 text-left">
            <span className="flex w-8 shrink-0 justify-center text-[var(--accent)]">
              <Icon name="logout" size={20} />
            </span>
            <span className="flex-1 whitespace-nowrap font-medium">Sign out</span>
          </button>
        </SignOutForm>
      </nav>

      <p className="muted flex items-center justify-between pt-2 text-[13px]">
        <Wordmark size={18} arabic />
        <span>{me.member.email}</span>
      </p>
    </div>
  );
}
