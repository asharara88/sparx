import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { child, pronouns } from "@/lib/names";
import { headsUpOn } from "@/lib/stretch-heads-up";
import { storyChild } from "@/lib/story";
import type { DailyStats, EntryRow, Me, RpcError } from "@/lib/types";
import { can } from "@/lib/types";
import { dayRange, fmtDate, todayYmd } from "@/lib/time";
import { ageWords } from "@/lib/norms";
import { currentMonth, storyMonth } from "@/lib/story";
import { getBrief } from "@/lib/assistant/brief";
import { reference } from "@/lib/who";
import { Photo } from "@/components/Photo";
import { PageHeader } from "@/components/PageHeader";
import { PrintButton } from "@/components/PrintButton";
import { Icon } from "@/components/Icon";
import { meOnce } from "@/lib/server/me";

export const dynamic = "force-dynamic";

/**
 * One month of the child's life on a page: the firsts with their photos, the numbers,
 * what was tried, and the helper's paragraph. Printable.
 */
export default async function StoryPage({ params, searchParams }: { params: Promise<{ month: string }>; searchParams: Promise<{ child?: string | string[] }> }) {
  const { month: monthParam } = await params;
  const asked = (await searchParams).child;
  const month = Number(monthParam);
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me;
  if (!can(me, "lana", "view")) redirect("/");
  // Whose story: `?child=` (the monthly push names the child), else the child on screen. With
  // What to Expect on (step 5) every child has one; without it, only the first child, as before.
  const each = headsUpOn(process.env, !!me.platform);
  const s = storyChild(me, typeof asked === "string" ? asked : null, each);
  if (!s) redirect("/baby?tab=about");
  const tz = me.household.timezone;
  const today = todayYmd(tz);
  if (!s.birth_date) redirect("/baby");
  const birth = s.birth_date;
  // The child is named in the address only when it is not the one on screen.
  const q = s.id === child(me)?.id ? "" : `?child=${s.id}`;
  const span = Number.isInteger(month) ? storyMonth(birth, month, today) : null;
  if (!span) redirect("/baby/story");
  const latest = currentMonth(birth, today);

  const [{ data: statsData }, { data: listData }, story] = await Promise.all([
    supabase.rpc("care_daily_stats", { p_subject_id: s.id, p_from: span.from, p_to: span.to }),
    supabase.rpc("care_entries_list", { p_subject_id: s.id, p_from: dayRange(span.from, tz).from, p_to: dayRange(span.to, tz).to }),
    can(me, "assistant", "view") ? getBrief(supabase, me, "story", false, { month, subject: s.id }).catch(() => null) : Promise.resolve(null),
  ]);
  const stats = statsData as DailyStats | RpcError | null;
  const days = stats?.ok ? stats.days : [];
  const entries = ((listData as { entries?: EntryRow[] } | null)?.entries ?? []) as EntryRow[];
  const firsts = entries.filter((e) => e.type_id === "lana.milestone").sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  const ids = firsts.map((e) => e.id);
  const { data: photos } = ids.length && can(me, "photos", "view") ? await supabase.from("attachments").select("entity_id, path").eq("entity_table", "care_entries").in("entity_id", ids).is("deleted_at", null).order("created_at") : { data: [] };
  const photoOf = new Map<string, string>();
  for (const p of (photos as { entity_id: string; path: string }[] | null) ?? []) if (!photoOf.has(p.entity_id)) photoOf.set(p.entity_id, p.path);
  const { data: doneData } = await supabase.rpc("activity_done_list", { p_subject_id: s.id, p_from: span.from, p_to: span.to });
  const tried = (((doneData as { items?: { id: string; title: string; done_on: string; done_by: string | null }[] } | null)?.items ?? []) as { id: string; title: string; done_on: string; done_by: string | null }[]);

  const sum = (k: keyof DailyStats["days"][number]) => days.reduce((a, d) => a + Number(d[k] ?? 0), 0);
  const weights = days.filter((d) => d.weight_kg != null);
  const w0 = weights[0] ?? null;
  const w1 = weights[weights.length - 1] ?? null;
  // The WHO median is a girl's, to 2 years (X4): nothing for anyone else.
  const ref = w1 ? reference("weight_kg", Math.floor((Date.parse(w1.day) - Date.parse(birth)) / 86_400_000), s.sex ?? null) : null;
  // Days with anything logged: the stats come back for every day of the month, empty or not.
  const logged = days.filter((d) => d.sleep_min > 0 || d.breast_count + d.bottle_count > 0 || d.diapers > 0 || d.pump_ml > 0 || d.weight_kg != null || d.length_cm != null || d.head_cm != null || d.milestones.length > 0);
  const slept = days.filter((d) => d.sleep_min > 0);
  const sleepPerDay = slept.length ? slept.reduce((a, d) => a + d.sleep_min, 0) / slept.length : 0;
  const longest = Math.max(0, ...days.map((d) => Number(d.longest_stretch_min ?? 0)));
  const hm = (min: number) => `${Math.floor(min / 60)} h${min % 60 ? ` ${Math.round(min % 60)} min` : ""}`;
  const numbers: [string, string][] = [];
  if (days.length) {
    const feeds = sum("breast_count") + sum("bottle_count");
    if (feeds) numbers.push(["Feeds", String(feeds)]);
    const bottleMl = sum("bottle_ml");
    if (bottleMl) numbers.push(["From bottles", bottleMl >= 1000 ? `${(bottleMl / 1000).toFixed(1).replace(/\.0$/, "")} l` : `${Math.round(bottleMl)} ml`]);
    if (sleepPerDay) numbers.push(["Sleep a day", hm(sleepPerDay)]);
    if (longest) numbers.push(["Longest stretch", hm(longest)]);
    // Every diaper once: a "Both" is in the wet and the dirty count alike.
    const nappies = sum("diapers");
    if (nappies) numbers.push(["Diapers", String(nappies)]);
    if (w1) numbers.push(["Weight", `${w1.weight_kg} kg${w0 && w0.day !== w1.day ? `, from ${w0.weight_kg} kg` : ""}`]);
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        back="/baby?tab=about"
        title={`${s.name}'s month ${month}`}
        subtitle={`${fmtDate(`${span.from}T12:00:00Z`, "UTC", { day: "numeric", month: "long", weekday: undefined })} to ${fmtDate(`${span.to}T12:00:00Z`, "UTC", { day: "numeric", month: "long", weekday: undefined })}${span.inProgress ? ", so far" : ""}. ${ageWords(birth, span.to)} old at the end.`}
        action={<PrintButton label="Print or save" className="btn btn-secondary" />}
      />
      <nav className="no-print flex items-center justify-between text-sm">
        {month > 1 ? (
          <Link prefetch={false} href={`/baby/story/${month - 1}${q}`} className="btn">
            <Icon name="back" size={16} /> Month {month - 1}
          </Link>
        ) : (
          <span />
        )}
        {month < latest ? (
          <Link prefetch={false} href={`/baby/story/${month + 1}${q}`} className="btn">
            Month {month + 1} <Icon name="forward" size={16} />
          </Link>
        ) : (
          <span />
        )}
      </nav>

      {story && story.ok && (
        <section className="card">
          <p className="whitespace-pre-wrap text-lg leading-relaxed">{story.brief.content}</p>
          <p className="muted mt-2 text-xs">Written by the helper from the log{span.inProgress ? "; it is rewritten each day while the month runs" : ""}.</p>
        </section>
      )}
      {/* No paragraph (no key, today's allowance used, an error): say nothing rather than a server message. */}

      {firsts.length > 0 && (
        <section className="card" aria-labelledby="firsts-h">
          <h2 id="firsts-h" className="font-semibold">
            Firsts
          </h2>
          <ul className="mt-2 flex flex-col gap-3">
            {firsts.map((e) => {
              const photo = photoOf.get(e.id) ?? null;
              return (
                <li key={e.id} className="flex gap-3">
                  {photo ? (
                    <Photo path={photo} alt="" className="h-28 w-28 shrink-0 rounded-xl object-cover" />
                  ) : (
                    <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)]">
                      <Icon name="star" size={24} className="text-[var(--accent)]" />
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block text-lg font-semibold">{String(e.payload.what ?? "Milestone")}</span>
                    <span className="muted block text-sm">{fmtDate(e.occurred_at, tz, { day: "numeric", month: "long" })}</span>
                    {e.note && <span className="muted block text-sm">{e.note}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {numbers.length > 0 && (
        <section className="card" aria-labelledby="numbers-h">
          <h2 id="numbers-h" className="font-semibold">
            The month in numbers
          </h2>
          {/* List rows: the measure on the left, its number on the right (DESIGN.md). */}
          <ul className="mt-1 flex flex-col">
            {numbers.map(([k, v]) => (
              <li key={k} className="row">
                <span className="flex-1">
                  {k}
                  {k === "Weight" && ref && <span className="muted block text-sm">WHO median {ref.p50.toFixed(1)} kg</span>}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{v}</span>
              </li>
            ))}
          </ul>
          <p className="muted mt-1 text-sm">
            {/* The daily stats count feeds, sleep, diapers, pumping, growth and firsts, not notes or medicine: say exactly that. */}
            {logged.length} day{logged.length === 1 ? "" : "s"} with feeds, sleep or diapers logged.
          </p>
        </section>
      )}

      {tried.length > 0 && (
        <section className="card" aria-labelledby="tried-h">
          <h2 id="tried-h" className="font-semibold">
            What you tried
          </h2>
          <ul className="mt-1 flex flex-col gap-0.5 text-sm">
            {tried.map((a) => (
              <li key={a.id}>
                {a.title} <span className="muted">· {a.done_on.slice(5)}{a.done_by ? ` · ${a.done_by}` : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {days.length === 0 && firsts.length === 0 && (
        <p className="card muted">Nothing was logged in this month.</p>
      )}
      <p className="muted no-print text-xs">A page like this is written for every month on {pronouns(s.sex).their} monthly birthday. Add a photo to a first from its entry and it appears here.</p>
    </div>
  );
}
