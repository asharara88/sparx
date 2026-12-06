import Link from "next/link";
import type { EntryRow } from "@/lib/types";
import { sleepDay } from "@/lib/sleep-day";
import { fmtDuration, fmtTime, zonedMidnight } from "@/lib/time";
import { SleepBar, SleepSince } from "@/components/SleepDayLive";
import { SleepHeadline } from "@/components/SleepHeadline";
import { napsLine } from "@/lib/stage";

/**
 * Sleep today, on the child's Today tab: what she is doing now and since when
 * (woke at 07:10, awake 2 h 15 min; asleep since 13:00), the day's sleep path
 * as one bar from midnight (the night she woke from, each nap, where "now" is),
 * and one line of sums. The times of each nap are in the list below, not here.
 * Server-rendered; the duration and the bar's "now" tick on the phone.
 */
export function SleepDay({ entries, day, timezone, nowIso, night, usualNaps = null, sums: showSums = true, since: showSince = true, homeCard = null, href = null, section = null }: { entries: EntryRow[]; day: string; timezone: string; nowIso?: string; night: { from: string; to: string }; /** Naps usual at this age (lib/stage): "2 of 2–3 naps". */ usualNaps?: [number, number] | null; /** "short" on Home: when she woke ("up at 06:10"); the strip above counts the naps (Home A, 6 December). */ sums?: boolean | "short"; /** On Home: the kind of her state card above, as the server drew it. The headline is drawn only while that card says nothing of sleep (a feed runs, or nothing is known), and follows the card on the phone (SleepHeadline). */ homeCard?: string | null; /** Off on Home, where her state card above already runs the clock. */ since?: boolean; /** The Sleep section, linked at the foot of the card. */ href?: string | null; /** On the Sleep section (24 November): the pager names the day, so no title; while she sleeps the running time on the head (6 December: the bar below holds Woke up now, not the clock); the day's feeds as thin marks on the bar; one line, the naps and the night that ended that morning. */ section?: { /** The night that ended that morning, in minutes; null with none logged. */ nightMin: number | null } | null }) {
  const start = zonedMidnight(day, timezone).getTime();
  const end = start + 24 * 3600 * 1000;
  const now = nowIso ? Math.min(Date.parse(nowIso), end) : end;
  const isToday = !!nowIso && Date.parse(nowIso) < end;
  const hours = (hhmm: string, fallback: number) => {
    const n = Number(hhmm.slice(0, 2)) + Number(hhmm.slice(3, 5) || 0) / 60;
    return Number.isFinite(n) ? n : fallback;
  };
  const hourOf = (ms: number) => {
    const p = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "numeric", hourCycle: "h23", timeZone: timezone }).format(new Date(ms)).split(":");
    return Number(p[0]) + Number(p[1]) / 60;
  };
  const s = sleepDay(entries, start, now, { bedtimeHour: hours(night.from, 19), morningHour: hours(night.to, 7), hourOf });
  if (!s.segments.length && s.state.kind === "unknown") return null;
  const at = (ms: number) => fmtTime(new Date(ms).toISOString(), timezone);
  const clockIso = new Date(now).toISOString();

  let headline: string;
  let since: { iso: string; prefix: string } | null = null;
  if (!isToday) headline = s.wokeAt ? `Up at ${at(s.wokeAt)}` : "Sleep that day";
  else if (s.state.kind === "asleep") {
    headline = `${s.state.sleep === "night" ? "Night" : "Nap"} since ${at(s.state.since)}`;
    since = { iso: new Date(s.state.since).toISOString(), prefix: "asleep " };
  } else if (s.state.kind === "awake" && s.state.since != null) {
    headline = `${s.state.afterNap ? "Up from a nap at" : "Woke up at"} ${at(s.state.since)}`;
    since = { iso: new Date(s.state.since).toISOString(), prefix: "awake " };
  } else headline = s.wokeAt ? `Up at ${at(s.wokeAt)}` : "Nothing logged yet today";
  // The day's total sleep is on the strip above; here only what the bar does not say.
  const upAt = s.wokeAt && !(s.state.kind === "awake" && !s.state.afterNap) ? `up at ${at(s.wokeAt)}` : null;
  const sums = [
    upAt,
    // Today with a usual count: "2 of 2–3 naps" (each nap's length is on the bar); a past day keeps its nap total.
    s.naps && !(isToday && usualNaps)
      ? `${napsLine(s.naps, usualNaps, isToday)}, ${Math.floor(s.napMin / 60) ? `${Math.floor(s.napMin / 60)} h ${s.napMin % 60 ? `${s.napMin % 60} min` : ""}`.trim() : `${s.napMin} min`}`
      : napsLine(s.naps, usualNaps, isToday),
  ].filter(Boolean);
  // Home's line: when she woke, and only that. The strip above counts the naps (Home A, 6 December).
  const short = [upAt].filter(Boolean);
  const label = `Sleep from midnight: ${s.segments.map((g) => `${g.kind} ${at(g.from)} to ${g.open ? "now" : at(g.to)}`).join(", ") || "none yet"}`;
  if (section) {
    const feeds = entries.filter((e) => e.type_id === "lana.feed").map((e) => Date.parse(e.occurred_at)).filter((t) => t >= start && t < end);
    // One line of figures (6 December): the naps as a plain count and the night that ended that
    // morning. What is usual is on the week's fold; when she got up ends the bar's night; the
    // longest stretch is on Trends. A family that says no nap reads "no nap", never "yet".
    const line = [
      napsLine(s.naps, usualNaps && usualNaps[0] === 0 ? usualNaps : null, isToday),
      section.nightMin ? `${isToday ? "last night" : "the night before"} ${fmtDuration(section.nightMin)}` : null,
    ].filter(Boolean);
    return (
      <section className="card tint-sleep flex flex-col gap-1" aria-label={isToday ? "Sleep today" : "Sleep that day"}>
        {/* Asleep, the head runs the clock: the bar below the screen holds Woke up now, not the time. */}
        <p className="card-head tabular-nums">
          {headline}
          {isToday && s.state.kind === "asleep" && since && (
            <>
              {" · "}
              <SleepSince sinceIso={since.iso} clockIso={clockIso} prefix="" plain />
            </>
          )}
        </p>
        <SleepBar segments={s.segments} dayStartMs={start} clockIso={clockIso} live={isToday} label={`${label}. Feeds at: ${feeds.map(at).join(", ") || "none"}`} marks={feeds} />
        <div className="-mt-1 flex justify-between text-[13px] opacity-80">
          <span>midnight</span>
          <span>noon</span>
          <span>midnight</span>
        </div>
        <p className="text-sm">{line.join(" · ")}</p>
      </section>
    );
  }
  return (
    <section className="card tint-sleep flex flex-col gap-2" aria-labelledby="sleep-day-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="sleep-day-h" className="section-title">Sleep today</h2>
        {since && showSince && <SleepSince sinceIso={since.iso} clockIso={clockIso} prefix={since.prefix} />}
      </div>
      {homeCard ? (
        <SleepHeadline serverKind={homeCard}>
          <p className="card-head tabular-nums">{headline}</p>
        </SleepHeadline>
      ) : (
        <p className="card-head tabular-nums">{headline}</p>
      )}
      <SleepBar segments={s.segments} dayStartMs={start} clockIso={clockIso} live={isToday} label={label} />
      <div className="muted -mt-1 flex justify-between text-[13px]">
        <span>midnight</span>
        <span>noon</span>
        <span>midnight</span>
      </div>
      {showSums && (showSums !== "short" || short.length > 0) && <p className="muted text-sm">{(showSums === "short" ? short : sums).join(" · ")}</p>}
      {href && (
        <Link prefetch={false} href={href} className="row-link -mb-2 flex min-h-[44px] items-center justify-end font-semibold no-underline">
          All sleep ›
        </Link>
      )}
    </section>
  );
}
