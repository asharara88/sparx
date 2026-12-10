import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { HomeSummary, Me, RpcError } from "@/lib/types";
import { can } from "@/lib/types";
import { ageDays } from "@/lib/norms";
import { dayRange, fmtDate, todayYmd } from "@/lib/time";
import type { EntryRow, Moment } from "@/lib/types";
import { endDay, headsUpOn, stretchDates } from "@/lib/stretch-heads-up";
import { FITS, nightsLine, reassureFor, reassureOn, sleepStretch } from "@/lib/stretch-reassure";
import { tipsFor } from "@/lib/child-guide";
import { child, childPronouns } from "@/lib/names";
import { Photo } from "@/components/Photo";
import { Icon } from "@/components/Icon";
import { BANDS, calendarFrom, leapWeek, startsIn, stretchHref, stretchNav } from "@/lib/leaps";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/DayPager";
import { Fold } from "@/components/Fold";
import { meOnce } from "@/lib/server/me";
import { homeSummary } from "@/lib/server/child";

export const dynamic = "force-dynamic";

/**
 * Week by week to three years, one stretch a card (DESIGN.md, "Week by week"; redrawn 24
 * November with Sprouty's cards in mind, in the frame Feeds and Sleep got). The pager names
 * the stretch ("Now" over "Weeks 21 to 25"); its arrows and a swipe go to the one before and
 * after, and the screen opens on the stretch the child is in. The card: her week and how far
 * through the stretch she is, what the stretch brings, one thing to try, the source. Under
 * it, a line of marks from birth to three years with her place and the card's; then every
 * stretch by name in one fold, to jump to one. Until now only four stretches could be read:
 * hers and the next three; the rest were titles in two folds.
 */
export default async function WeeksPage({ searchParams }: { searchParams: Promise<{ stretch?: string | string[] }> }) {
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me;
  if (!can(me, "lana", "view")) redirect("/");
  const { data: sumData } = await homeSummary(supabase, me);
  const summary = sumData as HomeSummary | RpcError;
  if (!summary.ok) redirect("/baby");
  const s = summary.subject;
  const today = todayYmd(me.household.timezone);
  // Counted from the due date for a baby born early (What to Expect, step 4; lib/leaps.ts).
  const from = calendarFrom(s.birth_date, s.profile);
  const early = !!from && from !== s.birth_date;
  const days = from ? ageDays(from, today) : null;
  const now = days != null ? leapWeek(days) : null;
  const nav = stretchNav((await searchParams).stretch, days);
  const band = BANDS[nav.index];
  const weeks = (b: (typeof BANDS)[number]) => `weeks ${b.fromWeek} to ${b.toWeek}`;
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
  // Where the card is from her: her own stretch, the next, or further either way.
  const off = nav.current == null ? null : nav.index - nav.current;
  const hers = off === 0 && now ? now : null;
  const length = band.toWeek - band.fromWeek + 1;
  const years = Math.round(BANDS[BANDS.length - 1].toWeek / 52);
  const place = `Stretch ${nav.index + 1} of ${BANDS.length}`;
  // What to Expect, step 2: a stretch behind her shows what those weeks held, her firsts and
  // the family's photos from them (one read, only on such a card, only with the switch on).
  const tz = me.household.timezone;
  const behind = from && days != null && endDay(band) <= days && headsUpOn(process.env, !!me.platform) ? stretchDates(from!, band) : null;
  // Step 3: on her own stretch, when it is about sleep, the reassurance the log earned (the
  // same rule as Home's notice; one read of the last week, only then).
  let reassure: ReturnType<typeof reassureFor> = null;
  // A parent's, as on Home (not a carer's, not while viewing as someone else), and never beside
  // the guide's red or yellow tip: that tip names the doctor, and usual stays apart from urgent.
  if (hers && sleepStretch(band) && me.role.id === "admin" && !me.preview && reassureOn(process.env, !!me.platform)) {
    const { data: wk } = await supabase.rpc("care_entries_list", { p_subject_id: s.id, p_from: new Date(Date.now() - 7 * 86_400_000).toISOString(), p_to: new Date(Date.now() + 3_600_000).toISOString() });
    const rows = ((wk as { entries?: EntryRow[] } | null)?.entries ?? []) as EntryRow[];
    const tip = tipsFor(rows, s.birth_date, Date.now(), { timezone: tz, feedGapMin: summary.types.find((t) => t.id === "lana.feed")?.due_after_min ?? undefined, name: s.name, sex: child(me)?.sex ?? null }).some((t) => t.level !== "info");
    reassure = tip ? null : reassureFor(rows, days, today, tz);
  }
  let firsts: EntryRow[] = [];
  let pics: string[] = [];
  if (behind) {
    const { data } = await supabase.rpc("care_entries_list", { p_subject_id: s.id, p_from: dayRange(behind.from, tz).from, p_to: dayRange(behind.to, tz).from });
    const got = data as { entries?: EntryRow[]; moments?: Moment[] } | null;
    const list = (got?.entries ?? []) as EntryRow[];
    firsts = list.filter((e) => e.type_id === "lana.milestone").sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
    // The entries' photos and the photos kept beside the log (past photos, bursts), oldest first.
    pics = [
      ...list.filter((e) => e.type_id !== "lana.milestone" && e.photos?.length).map((e) => ({ at: e.occurred_at, p: e.photos![0].thumb ?? e.photos![0].path })),
      ...(got?.moments ?? []).map((m) => ({ at: m.taken_at, p: m.thumb ?? m.path })),
    ]
      .sort((a, b) => a.at.localeCompare(b.at))
      .map((x) => x.p)
      .slice(0, 6);
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/baby?tab=about" title="Week by week" />
      <Pager
        prev={stretchHref(nav.prev, nav.home)}
        next={stretchHref(nav.next, nav.home)}
        title={off == null ? cap(weeks(band)) : off === 0 ? "Now" : off === 1 ? "Next" : off < 0 ? "Earlier" : "Later"}
        sub={off == null ? null : cap(weeks(band))}
        label="Stretches"
        prevLabel="The stretch before"
        nextLabel="The stretch after"
      />
      <section className="card tint-guide flex flex-col gap-2" aria-labelledby="stretch-h">
        <p className="flex items-baseline justify-between gap-2 text-[0.85rem]">
          <b>{hers ? `Week ${hers.week}${early ? ` from ${childPronouns(me).their} due date` : ""}` : cap(weeks(band))}</b>
          {hers ? <span className="opacity-90">week {hers.weekInBand} of {length}</span> : now && off != null && off > 0 ? <span className="opacity-90">{startsIn(band.fromWeek - now.week)}</span> : null}
        </p>
        {hers && (
          <div className="nap-bar" role="img" aria-label={`Week ${hers.weekInBand} of ${length} in this stretch`}>
            <span className="nap-bar-fill" style={{ width: `${Math.round((hers.weekInBand / length) * 100)}%` }} />
          </div>
        )}
        <h2 id="stretch-h" className="card-head">
          {band.title}
        </h2>
        {band.tough && <span className="pill self-start">often a harder stretch</span>}
        <h3 className="section-title mt-1 p-0">What it brings</h3>
        <p>{band.expect}</p>
        <h3 className="section-title mt-1 p-0">Try</h3>
        <p>{band.tip}</p>
        <p className="text-[0.85rem] opacity-90">Source: {band.source}</p>
      </section>
      {reassure && (
        <section className="card tint-sleep flex flex-col gap-1" aria-labelledby="nights-h">
          <h2 id="nights-h" className="font-semibold">
            {nightsLine(reassure.nights)}
          </h2>
          <p>{FITS}</p>
          <Link prefetch={false} href="/baby/when-to-call" className="row-link flex min-h-[44px] items-center gap-2 font-semibold">
            <span className="flex-1">Something does not look right? When to call</span>
            <Icon name="forward" size={18} />
          </Link>
        </section>
      )}
      {behind && (firsts.length > 0 || pics.length > 0) && (
        <section className="card flex flex-col gap-2" aria-labelledby="those-weeks-h">
          <h2 id="those-weeks-h" className="section-title p-0">
            In those weeks
          </h2>
          {firsts.length > 0 && (
            <ul className="flex flex-col">
              {firsts.map((e) => {
                const ph = e.photos?.[0];
                return (
                  <li key={e.id}>
                    <Link prefetch={false} href={`/baby/entry/${e.id}`} className="row row-link p-0">
                      {ph ? (
                        <Photo path={ph.thumb ?? ph.path} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                      ) : (
                        <span className="icon-disc tint-sleep" style={{ width: 36, height: 36 }}>
                          <Icon name="star" size={18} />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{String(e.payload.what ?? "A first")}</span>
                        <span className="muted block text-sm">{fmtDate(e.occurred_at, tz, { weekday: "short", day: "numeric", month: "short" })}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {pics.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {pics.map((p) => (
                <Photo key={p} path={p} alt="" className="aspect-square w-full" />
              ))}
            </div>
          )}
        </section>
      )}
      <figure className="stretch-pos" role="img" aria-label={`${place}, from birth to ${years} years${nav.current != null && off !== 0 ? `. ${s.name} is in stretch ${nav.current + 1}` : ""}`}>
        <span className="stretch-path">
          {BANDS.map((b, i) => (
            <i key={b.fromWeek} className={[i < nav.behind ? "done" : "", i === nav.current ? "here" : "", i === nav.index ? "view" : ""].filter(Boolean).join(" ") || undefined} />
          ))}
        </span>
        <figcaption>
          <span>birth</span>
          <span>{place.toLowerCase()}</span>
          <span>{years} years</span>
        </figcaption>
      </figure>
      <Fold title="All the stretches" hint={`birth to ${years} years`}>
        <ul className="flex flex-col">
          {BANDS.map((b, i) => (
            <li key={b.fromWeek} className="row p-0">
              <Link prefetch={false} replace href={stretchHref(i, nav.home)!} className="row-link flex min-h-[52px] w-full items-center gap-3 py-2" aria-current={i === nav.index ? "page" : undefined}>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{b.title}</span>
                  <span className="muted block text-sm">
                    {weeks(b)}
                    {b.tough ? " · often harder" : ""}
                  </span>
                </span>
                {i === nav.current && <span className="muted shrink-0 font-semibold">now</span>}
              </Link>
            </li>
          ))}
        </ul>
      </Fold>
      <p className="muted text-sm">Ages are typical, not deadlines. The doctor checks development at each visit; the "When to call" page lists the signs that need a call.</p>
    </div>
  );
}
