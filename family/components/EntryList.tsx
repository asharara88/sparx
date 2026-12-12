"use client";
import { useEffect, useMemo, useState } from "react";
import type { EntryRow, EntryType, Moment } from "@/lib/types";
import { describePayload, entryDetail, fmtDuration, fmtTime } from "@/lib/time";
import { foodOf, mealTitle, reactionOf, reactionWord } from "@/lib/food/log";
import { iconFor, tintFor } from "@/lib/tints";
import { photoUrls } from "@/lib/photos";
import { Icon } from "./Icon";
import { EntrySheet } from "./EntrySheet";
import { MomentSheet } from "./MomentSheet";
import { groupMoments, mergeByTime, type MomentGroup } from "@/lib/moments";

/** How long an entry lasted, minutes; none for a bottle (logged with its end at its start). */
export function lastedMin(e: Pick<EntryRow, "occurred_at" | "ended_at">): number | null {
  return e.ended_at ? Math.round((Date.parse(e.ended_at) - Date.parse(e.occurred_at)) / 60_000) || null : null;
}

/**
 * A meal's second line on the Meals screen: how it went, how much, "first time", the allergen,
 * then whatever else it holds ("Ate some · A few spoons · first time · allergen: egg · tummy: gas"). The food is the row's
 * first line and the reaction its pill, so neither is said twice; the meal word leads the
 * line where the food took the first ("Lunch · Half a bowl").
 */
function mealDetail(e: Pick<EntryRow, "occurred_at" | "payload">): string {
  const { food: _food, reaction: _reaction, which, went, amount, new_food, allergen, ...rest } = e.payload;
  return describePayload({ which: foodOf(e) ? which : null, went, amount, new_food, allergen, ...rest });
}

/**
 * The day's entries as a timeline list (time, icon, what, who). Tapping one opens its edit
 * sheet in place (EntrySheet), never a separate page.
 */
export function EntryList({ entries, types, timezone, canEdit, canDelete, bare = false, running: runningIds = [], mealFirst = false, moments = [] }: { entries: EntryRow[]; /** Past photos of the child taken in this window (migration 7135): rows of their own, at their time. */ moments?: Moment[]; types: EntryType[]; timezone: string; canEdit: boolean; canDelete: boolean; /** Inside a fold: no card of its own (a card in a card). */ bare?: boolean; /** The ids of the timers running now (home_summary's ongoing): those rows say "now". Having no end is not enough to tell: a bottle saved from the full form has none either. */ running?: readonly string[]; /** The Meals screen only: a meal's row leads with the food (else the meal word, else "Meal") and wears a reaction as an amber pill on the right, where it is never cut. The child's Today tab draws its day with this list and keeps its rows as they are. */ mealFirst?: boolean }) {
  const [open, setOpen] = useState<EntryRow | null>(null);
  // Each entry's first photo, as its small picture (an older photo has none: the photo itself).
  // The paths came with the list; one request signs them all, and only when the day has any.
  const groups = useMemo(() => groupMoments(moments), [moments]);
  const [openPhotos, setOpenPhotos] = useState<MomentGroup<Moment> | null>(null);
  const thumbs = useMemo(() => new Map([
    ...entries.filter((e) => e.photos?.length).map((e) => [e.id, e.photos![0].thumb ?? e.photos![0].path] as const),
    ...groups.map((g) => [g.id, g.items[0].thumb ?? g.items[0].path] as const),
  ]), [entries, groups]);
  const rows = useMemo(() => mergeByTime(entries, groups), [entries, groups]);
  const wanted = useMemo(() => Array.from(new Set(thumbs.values())).sort().join("\n"), [thumbs]);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void photoUrls(wanted.split("\n")).then((m) => { if (live) setUrls(m); }).catch(() => undefined);
    return () => { live = false; };
  }, [wanted]);
  return (
    <>
      <ul className={`${bare ? "" : "card "}flex flex-col p-0`}>
        {rows.map((row) => {
          if (row.kind === "photos") {
            const g = row.group;
            const src = urls.get(thumbs.get(g.id)!);
            return (
              <li key={`p-${g.id}`} className={bare ? "row" : "row px-4"}>
                <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpenPhotos(g)}>
                  <span className="w-12 shrink-0 font-semibold tabular-nums">{fmtTime(g.at, timezone)}</span>
                  <span aria-hidden className={`icon-disc tint-${tintFor("note")}`} style={{ width: 32, height: 32 }}>
                    <Icon name="camera" size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{g.items.length > 1 ? `${g.items.length} photos` : "Photo"}</span>
                    <span className="muted block truncate text-sm">{g.items[0].by_name ?? ""}</span>
                  </span>
                  <span className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-[var(--card-2)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {src && <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
                  </span>
                </button>
              </li>
            );
          }
          const e = row.entry;
          const len = lastedMin(e);
          const key = e.type_id.split(".")[1];
          const icon = iconFor(key);
          const meal = mealFirst && key === "meal";
          const detail = meal ? mealDetail(e) : entryDetail(e.payload, !!len);
          const reaction = meal ? reactionOf(e) : "";
          // A timer still going: a sleep with no end, as always; anything else only when the server says it runs.
          const running = !e.ended_at && (e.type_id === "lana.sleep" || runningIds.includes(e.id));
          return (
            <li key={e.id} className={bare ? "row" : "row px-4"}>
              {/* DESIGN.md, list rows: the time and what, the detail and who under it ("Left breast ·
                  Dana"), and the row's one number, how long, on the right. When it ended is in the sheet. */}
              <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(e)}>
                <span className="w-12 shrink-0 font-semibold tabular-nums">{fmtTime(e.occurred_at, timezone)}</span>
                {/* Under 360 px the picture goes (its row names the kind) and the words keep its room:
                    a sleep read "S… C…" at 320 px beside "4 h 45 min" (12 December). */}
                <span aria-hidden className={`icon-disc tint-${tintFor(key)} ${icon ? "" : "text-lg"} max-[359px]:hidden`} style={{ width: 32, height: 32 }}>
                  {icon ? <Icon name={icon} size={17} /> : e.icon}
                </span>
                <span className="min-w-0 flex-1">
                  {/* A food is the family's own words ("cereal with milk, strawberries"): it may take a second line rather than be cut. */}
                  <span className={meal ? "line-clamp-2 font-semibold [overflow-wrap:anywhere]" : "block truncate font-semibold"}>{meal ? mealTitle(e) : e.type_label}</span>
                  <span className="muted block truncate text-sm">{[detail, e.note, e.attributed_name ?? e.logged_by_name].filter(Boolean).join(" · ")}</span>
                </span>
                {thumbs.has(e.id) && (
                  // A fixed box, so the row does not move when the picture arrives.
                  <span className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-[var(--card-2)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {urls.get(thumbs.get(e.id)!) && <img src={urls.get(thumbs.get(e.id)!)} alt={`Photo${e.photos!.length > 1 ? `s (${e.photos!.length})` : ""}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
                  </span>
                )}
                {reaction ? <span className="pill pill-warn shrink-0">{reactionWord(reaction)}</span> : len ? <span className="shrink-0 font-semibold tabular-nums">{fmtDuration(len)}</span> : running ? <span className="muted shrink-0 font-semibold">now</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {openPhotos && <MomentSheet key={openPhotos.id} items={openPhotos.items} timezone={timezone} canEdit={canDelete} onClose={() => setOpenPhotos(null)} />}
      {open && <EntrySheet key={open.id} entry={open} type={types.find((t) => t.id === open.type_id)} timezone={timezone} canEdit={canEdit} canDelete={canDelete} onClose={() => setOpen(null)} />}
    </>
  );
}
