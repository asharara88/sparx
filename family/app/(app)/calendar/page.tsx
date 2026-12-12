import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { CalendarData, DueItem, HomeSummary, Me, Member, RpcError, Suggestion } from "@/lib/types";
import { can } from "@/lib/types";
import { addDays, todayYmd } from "@/lib/time";
import { CalendarView } from "@/components/CalendarView";
import { PlanButton } from "@/components/PlanButton";
import { meOnce } from "@/lib/server/me";
import { plannedForCalendar } from "@/lib/food/calendar-meals";
import { homeSummary } from "@/lib/server/child";

export const dynamic = "force-dynamic";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me;
  if (!can(me, "calendar", "view")) redirect("/");
  const tz = me.household.timezone;
  const today = todayYmd(tz);
  const { d } = await searchParams;
  const from = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today;
  const to = addDays(from, 13);
  // The week's planned meals, for whoever the plan screen opens for: the child's log, not the simple screen.
  const seesMeals = can(me, "lana", "view") && !me.member.simple_mode;
  const [{ data: cal }, { data: members }, { data: sugData }, { data: dueData }, { data: sumData }] = await Promise.all([
    supabase.rpc("calendar_list", { p_from: from, p_to: to }),
    supabase.from("members").select("id, display_name").eq("is_active", true).order("display_name"),
    supabase.rpc("suggestions_list"),
    can(me, "lana", "view") ? supabase.rpc("care_due_list", { p_days_ahead: Math.max(14, Math.round((new Date(to).getTime() - new Date(today).getTime()) / 86400000) + 1) }) : Promise.resolve({ data: null }),
    seesMeals ? homeSummary(supabase, me) : Promise.resolve({ data: null }),
  ]);
  const due = ((dueData as { items?: DueItem[] } | null)?.items ?? []).filter((d) => d.kind === "treatment" || d.kind === "vaccine");
  const plan = (((sugData as { suggestions?: Suggestion[] } | null)?.suggestions ?? []) as Suggestion[]).find((s) => s.kind === "plan") ?? null;
  const canPlan = can(me, "calendar", "add") && can(me, "assistant", "view");
  const data = cal as CalendarData | RpcError;
  if (!data.ok) redirect("/");
  // Words only reach the phone: the summary and the child's row stay here.
  const meals = seesMeals ? plannedForCalendar(sumData as HomeSummary | RpcError | null, tz, today, me.role.id === "admin") : [];
  // Calendar answers "what's on?" (DESIGN.md, rule 1): the child's next feeds stay on Home and
  // her page. The week's draft sits under the days, a quiet line, so the one filled button is Add.
  // The week's planned meals are read from the plan (one row a day, a link to it), never stored here.
  return (
    <CalendarView
      data={data}
      from={from}
      today={today}
      members={((members as Pick<Member, "id" | "display_name">[]) ?? []).map((m) => ({ id: m.id, name: m.display_name }))}
      due={due}
      meals={meals}
      footer={canPlan ? <PlanButton existing={plan} /> : null}
    />
  );
}
