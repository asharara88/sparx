"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { EntryRow, EntryType } from "@/lib/types";
import { can } from "@/lib/types";
import { useMe } from "@/lib/me-context";
import { iconFor, tintFor } from "@/lib/tints";
import { Sheet } from "./Sheet";
import { MoodTap } from "./MoodTap";
import { Backfill } from "./Backfill";
import { PastPhotos } from "./PastPhotos";
import { Icon } from "./Icon";
import { onLogHere, takeLogFrom } from "@/lib/log-bus";
import type { DayPlan } from "@/lib/day";
import { forChild, namedChild } from "@/lib/names";

/**
 * The log sheet (DESIGN.md, "The bottom bar"): how she is right now (one tap), every kind
 * of entry as a row, and "From earlier" for something that was missed. The bar's ＋ opens
 * it from anywhere (it lands here with ?log=1); on a past day the page's own bottom button
 * opens "Add to this day". Home keeps the four most common as rows. In a home whose day says
 * no milk is stored (lib/day.ts) Pump leaves the list; Feed and Diaper always stay, so
 * nothing a family may still need is out of reach.
 */
export function LogMenu({ subjectId, types, timezone, day, isToday, entries, todayEntries, feedIntervalMin, milkClock, solids = true, plan = null }: { subjectId: string; types: EntryType[]; timezone: string; day: string; isToday: boolean; entries: EntryRow[]; todayEntries: EntryRow[]; feedIntervalMin: number; /** Milk feeds have a next-due time (a baby, or a toddler whose day keeps the clock): "From earlier" may say a feed looks missed. */ milkClock: boolean; /** Meals are offered once the child eats (lib/stage), or once one was logged. */ solids?: boolean; /** The home's plan (lib/day.ts dayPlan). Absent, or with no saved day, the sheet is as it always was. */ plan?: Pick<DayPlan, "milk" | "diapers" | "on"> | null }) {
  const me = useMe();
  const router = useRouter();
  // Two or more children: the sheets name the child they log for (the id the page drew them with).
  const kidName = namedChild(me, subjectId);
  const path = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState<"menu" | "earlier" | "photos" | null>(null);
  // Opened by the bar's ＋ on another screen: closing it goes back there.
  const backOnClose = useRef(false);
  // The bar's ＋ on this screen opens the sheet in place (lib/log-bus); on a past day it goes to today.
  useEffect(() => (isToday ? onLogHere(() => setOpen("menu")) : undefined), [isToday]);
  // The bar's ＋ from another screen arrives as ?log=1: open the sheet, and drop the flag so Back does not reopen it.
  const wanted = params.get("log") === "1";
  useEffect(() => {
    if (!wanted) return;
    backOnClose.current = takeLogFrom();
    setOpen("menu");
    const rest = new URLSearchParams(params.toString());
    rest.delete("log");
    router.replace(rest.size ? `${path}?${rest}` : path, { scroll: false });
  }, [wanted, params, path, router]);
  const close = useCallback(() => {
    setOpen(null);
    if (backOnClose.current) {
      backOnClose.current = false;
      router.back();
    }
  }, [router]);
  if (!can(me, "lana", "add")) return null;
  return (
    <>
      {!isToday && (
        <div className="bottom-action">
          <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => setOpen("earlier")}>
            <Icon name="plus" size={20} /> Add to this day
          </button>
        </div>
      )}
      {open === "menu" && (
        <Sheet title={forChild("Log", kidName)} onClose={close}>
          <MoodTap bare subjectId={subjectId} today={todayEntries} timezone={timezone} />
          <ul className="card flex flex-col p-0">
            {types
              .filter((t) => t.key !== "mood" && (t.key !== "meal" || solids || entries.some((e) => e.type_id === t.id)) && (t.key !== "pump" || plan?.on.pump !== false))
              .map((t) => {
                const icon = iconFor(t.key);
                return (
                <li key={t.id} className="row px-4">
                  <Link prefetch={false} href={`/baby/log/${t.key}`} className="row-link flex min-h-[44px] w-full items-center gap-3">
                    {/* The same line icon as Home's rows; a type the family made up keeps its emoji. */}
                    <span aria-hidden className={`icon-disc tint-${tintFor(t.key)} ${icon ? "" : "text-xl"}`} style={{ width: 36, height: 36 }}>
                      {icon ? <Icon name={icon} size={19} /> : t.icon}
                    </span>
                    <span className="flex-1 font-semibold">{t.label}</span>
                    <Icon name="forward" size={18} className="muted" />
                  </Link>
                </li>
                );
              })}
            <li className="row px-4">
              <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setOpen("earlier")}>
                <span aria-hidden className="icon-disc" style={{ width: 36, height: 36 }}>
                  <Icon name="history" size={20} />
                </span>
                <span className="flex-1 font-semibold">From earlier</span>
                <Icon name="forward" size={18} className="muted" />
              </button>
            </li>
          </ul>
        </Sheet>
      )}
      {open === "earlier" && (
        <Sheet title={forChild(isToday ? "From earlier" : "Add to this day", kidName)} onClose={close}>
          <Backfill bare defaultOpen onSaved={close} subjectId={subjectId} types={types} timezone={timezone} day={day} entries={entries} feedIntervalMin={feedIntervalMin} milkClock={milkClock} plan={plan} />
          {/* Past photos (migration 7130): a parent's, from the phone's library. Not a log entry, so not one of the kinds above. */}
          {me.role.id === "admin" && !me.preview && can(me, "photos", "add") && (
            <ul className="card mt-3 flex flex-col p-0">
              <li className="row px-4">
                <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setOpen("photos")}>
                  <span aria-hidden className="icon-disc tint-notes" style={{ width: 36, height: 36 }}>
                    <Icon name="camera" size={19} />
                  </span>
                  <span className="flex-1 font-semibold">Photos from your phone</span>
                  <Icon name="forward" size={18} className="muted" />
                </button>
              </li>
            </ul>
          )}
        </Sheet>
      )}
      {open === "photos" && (
        <Sheet title="Photos from your phone" onClose={close}>
          <PastPhotos subjectId={subjectId} timezone={timezone} onDone={close} />
        </Sheet>
      )}

    </>
  );
}
