"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EntryRow, EntryType } from "@/lib/types";
import { can } from "@/lib/types";
import { useMe } from "@/lib/me-context";
import { supabaseBrowser } from "@/lib/supabase/client";
import { newClientId, sendOrQueue } from "@/lib/offline";
import { fmtTime, fromLocalInput, toLocalInput } from "@/lib/time";
import { iconFor } from "@/lib/tints";
import { clockMarks, maxDurationMin, type When, whenToIso } from "@/lib/when";
import { bottleChoices, NAP_LENGTHS, overlappingSleep } from "@/lib/backlog";
import { WhenChips } from "@/components/WhenChips";
import { Icon } from "@/components/Icon";
import type { DayPlan } from "@/lib/day";
import { namedChild, queuedName } from "@/lib/names";

const LASTED: Record<string, readonly number[]> = { sleep: NAP_LENGTHS, feed: [5, 10, 15, 20, 30] };

/**
 * "Forgot to log something?" One card that writes a finished entry into the
 * past: what, when it started, how long it lasted (for sleeps and
 * breastfeeds), and the one or two details the type needs. Collapsed to a
 * line until tapped. On a past day the time defaults to that day. `bare` drops the card
 * and its heading, for inside a sheet that already says what it is. A bottle starts on
 * the last amount; a sleep on top of one already logged asks before it is saved.
 * With a saved day (lib/day.ts) it offers what the family logs: no Bottle or Breastfeed
 * where milk is not logged, no Diaper where diapers are not, no Pump where no milk is stored.
 */
export function Backfill({ subjectId, types, timezone, day, entries = [], feedIntervalMin = 180, milkClock, defaultOpen = false, bare = false, onSaved, plan = null }: { subjectId: string; types: EntryType[]; timezone: string; day: string; entries?: EntryRow[]; feedIntervalMin?: number; /** Milk feeds have a next-due time (a baby, or a toddler whose day keeps the clock): from 12 months no feed is "missed" otherwise (R2). */ milkClock: boolean; defaultOpen?: boolean; bare?: boolean; onSaved?: () => void; /** The home's plan (lib/day.ts dayPlan). Absent, or with no saved day, the choices are as they always were. */ plan?: Pick<DayPlan, "milk" | "diapers" | "on"> | null }) {
  const me = useMe();
  const router = useRouter();
  const flags = me.member as unknown as Record<string, boolean>;
  // Two or more children: the child this sheet saves for, by the id the page drew it with.
  const kidName = namedChild(me, subjectId);
  const feedType = types.find((t) => t.key === "feed");
  const breastfeeds = !!feedType?.settings?.timer_flag && !!flags[feedType.settings.timer_flag!];
  // What the day leaves out; each is false with no plan and with no saved day.
  const noMilk = plan?.milk === "off";
  const noDiaper = plan?.diapers === "potty" || plan?.diapers === "off";
  const noPump = plan?.on.pump === false;
  const choices = useMemo(() => {
    const out: { key: string; label: string; icon: string | null; type: EntryType; payload: Record<string, unknown>; lasted: boolean }[] = [];
    for (const t of types) {
      if (t.key === "feed") {
        if (noMilk) continue;
        out.push({ key: "bottle", label: "Bottle", icon: t.icon, type: t, payload: { method: "Bottle" }, lasted: false });
        if (breastfeeds) out.push({ key: "breast", label: "Breastfeed", icon: t.icon, type: t, payload: { method: "Breast" }, lasted: true });
      } else if (t.key === "diaper" && !noDiaper) out.push({ key: "diaper", label: t.label, icon: t.icon, type: t, payload: {}, lasted: false });
      else if (t.key === "sleep") out.push({ key: "sleep", label: t.label, icon: t.icon, type: t, payload: {}, lasted: true });
      else if (t.key === "pump" && breastfeeds && !noPump) out.push({ key: "pump", label: t.label, icon: t.icon, type: t, payload: {}, lasted: false });
    }
    return out;
  }, [types, breastfeeds, noMilk, noDiaper, noPump]);

  const today = toLocalInput(new Date().toISOString(), timezone).slice(0, 10);
  const pastDay = day < today;
  const [open, setOpen] = useState(defaultOpen);
  const [what, setWhat] = useState<string | null>(null);
  // Today starts on the clock time about half an hour back (a chip, so it shows as picked).
  const startWhen = (): When => (pastDay ? { kind: "at", local: `${day}T12:00` } : { kind: "at", local: clockMarks(Date.now(), (iso) => toLocalInput(iso, timezone), 3)[2] });
  const [when, setWhen] = useState<When>(startWhen);
  const [lasted, setLasted] = useState<number | null>(null);
  const [detail, setDetail] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  // A time typed in When that is incomplete or refused holds Save.
  const [whenBad, setWhenBad] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // A sleep that lands on one already logged: shown once, then "Save anyway" saves it.
  const [clash, setClash] = useState<EntryRow | null>(null);

  // A nudge: nothing fed for well over the usual gap while the child was awake.
  const hint = useMemo(() => {
    if (pastDay || !feedType || !milkClock) return null;
    const now = Date.now();
    const feeds = entries.filter((e) => e.type_id === feedType.id).sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
    const asleep = entries.some((e) => e.type_id === "lana.sleep" && !e.ended_at);
    const last = feeds[0];
    if (!last || asleep) return null;
    const gapMin = Math.floor((now - Date.parse(last.occurred_at)) / 60_000);
    if (gapMin < feedIntervalMin + 45 || gapMin > 12 * 60) return null;
    return `Nothing fed since ${fmtTime(last.occurred_at, timezone)}, ${Math.round(gapMin / 60 * 10) / 10} h ago. Missed one?`;
  }, [entries, feedType, feedIntervalMin, milkClock, pastDay, timezone]);

  const choice = choices.find((c) => c.key === what) ?? null;
  const nowMs = Date.now();
  const startIso = whenToIso(when, nowMs, (l) => fromLocalInput(l, timezone));
  const cap = maxDurationMin(startIso, nowMs);
  const lastBottle = entries.filter((e) => e.type_id === feedType?.id && e.payload.method === "Bottle").sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))[0];
  const bottle = bottleChoices((feedType?.fields.find((f) => f.key === "amount_ml")?.quick ?? [60, 90, 120, 150]) as number[], Number(lastBottle?.payload.amount_ml) || null);
  const milkOptions = (feedType?.fields.find((f) => f.key === "milk")?.options ?? []) as string[];
  const diaperKinds = (types.find((t) => t.key === "diaper")?.fields.find((f) => f.key === "kind")?.options ?? ["Wet", "Dirty", "Both"]) as string[];
  const pumpQuick = (types.find((t) => t.key === "pump")?.fields.find((f) => f.key === "amount_ml")?.quick ?? [90, 120, 150, 180]) as number[];
  const ready = !!choice && (!choice.lasted || lasted != null) && (choice.key !== "bottle" || detail.amount_ml != null) && (choice.key !== "diaper" || !!detail.kind) && (choice.key !== "pump" || detail.amount_ml != null) && (choice.key !== "breast" || !!detail.side);
  // A greyed-out Save says what it still needs, so it never looks broken.
  const missing =
    choice && choice.lasted && lasted == null ? "Pick how long"
    : choice && (choice.key === "bottle" || choice.key === "pump") && detail.amount_ml == null ? "Pick an amount"
    : choice?.key === "diaper" && !detail.kind ? "Pick wet or dirty"
    : choice?.key === "breast" && !detail.side ? "Pick a side"
    : "Save";

  async function save(anyway = false) {
    if (!choice || !ready) return;
    const endIso = choice.lasted && lasted != null ? new Date(Date.parse(startIso) + Math.min(lasted, cap || lasted) * 60_000).toISOString() : null;
    if (choice.key === "sleep" && !anyway) {
      const other = overlappingSleep(entries, Date.parse(startIso), Date.parse(endIso ?? new Date(nowMs).toISOString()), nowMs, choice.type.id);
      if (other) return setClash(other);
    }
    setClash(null);
    setBusy(true);
    setMsg(null);
    const payload = { ...choice.payload, ...detail, ...(choice.key === "breast" && lasted != null ? { duration_min: lasted } : {}) };
    const r = await sendOrQueue(supabaseBrowser(), { client_id: newClientId(), subject_id: subjectId, type_id: choice.type.id, occurred_at: startIso, ended_at: endIso, payload, note: null, ...queuedName(kidName) });
    // A pump's bottle goes in the fridge only with the server; otherwise say the count was not updated.
    let fridge = "";
    if (choice.key === "pump" && detail.amount_ml && r.status !== "error") {
      let added = false;
      if (r.status === "saved") {
        try {
          const { data, error } = await supabaseBrowser().rpc("milk_add", { p_amount_ml: detail.amount_ml, p_location: "fridge", p_pumped_at: startIso, p_note: null });
          added = !error && !!(data as { ok?: boolean } | null)?.ok;
        } catch {
          added = false;
        }
      }
      if (!added) fridge = " The fridge count was not updated: add the bottle on Milk.";
    }
    setBusy(false);
    if (r.status === "error") return setMsg(r.message);
    setMsg(`${choice.label} saved for ${fmtTime(startIso, timezone)}${endIso ? ` to ${fmtTime(endIso, timezone)}` : ""}${r.status === "queued" ? " (will send when back online)" : ""}.${fridge}`);
    setWhat(null);
    setLasted(null);
    setDetail({});
    setWhen(startWhen());
    router.refresh();
    // Closing the sheet would hide a fridge warning: it stays open to be read.
    if (r.status === "saved" && !fridge) onSaved?.();
  }

  if (!can(me, "lana", "add") || choices.length === 0) return null;
  if (!open) {
    return (
      <button type="button" className={`card flex items-center gap-3 text-left ${hint ? "ring-2 ring-[var(--warn)]" : ""}`} onClick={() => setOpen(true)}>
        <Icon name="history" size={22} className="shrink-0 text-[var(--accent)]" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{hint ?? (pastDay ? "Add something to this day" : "Forgot to log something?")}</span>
          <span className="muted block text-sm">{hint ? "Add it from earlier in a few taps." : "A feed, a diaper or a nap from earlier, in a few taps."}</span>
        </span>
        <span aria-hidden className="muted">
          ›
        </span>
      </button>
    );
  }
  return (
    <section className={bare ? "flex flex-col gap-3" : "card flex flex-col gap-3"} aria-labelledby="backfill-h">
      <div className={bare ? "sr-only" : "flex items-baseline justify-between"}>
        <h2 id="backfill-h" className="font-semibold">
          {pastDay ? `Add to ${day}` : "Log something from earlier"}
        </h2>
        {!bare && (
          <button type="button" className="text-sm font-semibold text-[var(--accent)]" onClick={() => setOpen(false)}>
            Close
          </button>
        )}
      </div>
      {hint && <p className="notice notice-warn text-sm">{hint}</p>}
      <div className="flex flex-wrap gap-2" role="group" aria-label="What">
        {choices.map((c) => (
          <button key={c.key} type="button" className="chip min-h-[48px]" aria-pressed={what === c.key} disabled={busy} onClick={() => { setWhat(c.key); setLasted(null); setClash(null); setDetail(c.key === "bottle" && bottle.usual ? { amount_ml: bottle.usual } : {}); }}>
            {(() => {
              const icon = iconFor(c.type.key);
              return icon ? <Icon name={icon} size={18} /> : <span aria-hidden>{c.icon}</span>;
            })()}{" "}
            {c.label}
          </button>
        ))}
      </div>
      {choice && (
        <>
          <p className="muted text-sm">{choice.lasted ? "Started" : "When"}</p>
          <WhenChips value={when} onChange={(w) => { setWhen(w); setClash(null); }} timezone={timezone} marks={pastDay ? 0 : undefined} day={pastDay ? day : null} onValid={(ok) => setWhenBad(!ok)} alwaysOpen />
          {choice.lasted && (
            <>
              <p className="muted text-sm">Lasted{cap > 0 && cap < 180 ? ` (up to ${cap} min, until now)` : ""}</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="How long">
                {(LASTED[choice.key === "breast" ? "feed" : "sleep"] ?? []).filter((m) => cap === 0 || m <= cap || m === LASTED.feed[0]).map((m) => (
                  <button key={m} type="button" className="chip" aria-pressed={lasted === m} disabled={busy} onClick={() => { setLasted(m); setClash(null); }}>
                    {m} min
                  </button>
                ))}
              </div>
            </>
          )}
          {choice.key === "bottle" && (
            <>
              {milkOptions.length > 0 && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Which milk">
                  {milkOptions.map((m) => (
                    <button key={m} type="button" className="chip" aria-pressed={detail.milk === m} disabled={busy} onClick={() => setDetail({ ...detail, milk: m })}>
                      {m}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2" role="group" aria-label="How much">
                {bottle.amounts.map((ml) => (
                  <button key={ml} type="button" className="chip" aria-pressed={detail.amount_ml === ml} disabled={busy} onClick={() => setDetail({ ...detail, amount_ml: ml })}>
                    {ml} ml
                  </button>
                ))}
              </div>
            </>
          )}
          {choice.key === "breast" && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Which side">
              {["Left", "Right", "Both"].map((s) => (
                <button key={s} type="button" className="chip" aria-pressed={detail.side === s} disabled={busy} onClick={() => setDetail({ ...detail, side: s })}>
                  {s}
                </button>
              ))}
            </div>
          )}
          {choice.key === "diaper" && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="What kind">
              {diaperKinds.map((k) => (
                <button key={k} type="button" className="chip" aria-pressed={detail.kind === k} disabled={busy} onClick={() => setDetail({ ...detail, kind: k })}>
                  {k}
                </button>
              ))}
            </div>
          )}
          {choice.key === "pump" && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="How much">
              {pumpQuick.map((ml) => (
                <button key={ml} type="button" className="chip" aria-pressed={detail.amount_ml === ml} disabled={busy} onClick={() => setDetail({ ...detail, amount_ml: ml })}>
                  {ml} ml
                </button>
              ))}
            </div>
          )}
          {clash ? (
            <div className="notice notice-warn flex flex-col gap-2" role="alert">
              <p className="font-semibold">
                On top of a sleep from {fmtTime(clash.occurred_at, timezone)}
                {clash.ended_at ? ` to ${fmtTime(clash.ended_at, timezone)}` : ", still going"}.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Link prefetch={false} href={`/baby/entry/${clash.id}`} className="btn">
                  Change it
                </Link>
                <button type="button" className="btn" disabled={busy || whenBad} onClick={() => void save(true)}>
                  Save anyway
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn-primary min-h-[56px]" disabled={!ready || busy || whenBad} onClick={() => void save()}>
              {ready ? `Save ${choice.label.toLowerCase()}${kidName ? ` for ${kidName}` : ""} at ${fmtTime(startIso, timezone)}` : missing}
            </button>
          )}
        </>
      )}
      {msg && (
        <p role="status" className="notice notice-ok text-sm">
          {msg}
        </p>
      )}
    </section>
  );
}
