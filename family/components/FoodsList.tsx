"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Icon } from "./Icon";

/** A reaction on record: the words ("Rash after egg"), the day under them, and the meal it opens. */
export type FoodsReaction = { id: string; words: string; when: string };
/** One row of Allergens or Foods: the name, how often it was logged, the pill it wears (or none) and the day it was last logged. */
export type FoodsRow = { key: string; name: string; times: number; pill: string | null; last: string; /** Foods only (migration 7140): meals she refused, and her tummy after ("gas twice"). */ refused?: number; tummy?: string[] };

/** The Allergens rows that show before the fold, and the Foods rows. */
const ALLERGEN_ROWS = 4;
const FOOD_ROWS = 5;

/**
 * Where a row's count sits: on the row's right (false), or inside the opened row, before the
 * day (true). Both lists show it on the row: measured on 3 December at 390 px, the full case
 * (nine allergens, 20 foods, two reactions) read 10 numbers of 12. A log where every row that
 * shows was logged twice or more would read 13; with the Foods counts inside (`f: true`), 8.
 */
const COUNT_INSIDE = { a: false, f: false };

/** How often, in the words of the log: "once", "3 times". */
const timesWords = (n: number) => (n === 1 ? "once" : `${n} times`);
/** The same inside an opened row, where it reads as a sentence: "refused twice". */
const oftenWords = (n: number) => (n === 2 ? "twice" : timesWords(n));

/**
 * "{Name}'s foods", the lists (DESIGN.md, "Feeding"): what her meal log holds, as facts.
 *
 * Reactions, only if there are any: each opens its meal, and the last row is the way to the
 * Emergency card, as About her has it. Allergens: only what was logged, newest first, with
 * how often and an amber pill with the reaction if one followed; four rows, the rest behind
 * "All 9 allergens". Foods: newest first, a plain pill "a taste" when the last amount was A
 * taste; five rows, the rest behind "All 20 foods". A row holds one number at most and opens
 * where it stands to the rest.
 *
 * Nothing here says what to do with a food: the word is always "logged", and the page's last
 * line says what the log cannot know. For a parent, an opened food has "Same as…": a food typed
 * another way ("Zucchini day 2") is given another food's name on every meal it was logged with.
 */
export function FoodsList({ reactions, allergens, foods, merge = null }: { reactions: FoodsReaction[]; allergens: FoodsRow[]; foods: FoodsRow[]; /** Her id, for a parent: an opened food can be said to be the same as another. */ merge?: string | null }) {
  // The one row open, of either list ("a:Egg", "f:carrot").
  const [open, setOpen] = useState<string | null>(null);
  // "Same as…": the food picked for the open row, and what the database said if it refused.
  const [same, setSame] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  const router = useRouter();
  const toggle = (id: string, shown: boolean) => { setOpen(shown ? null : id); setSame(""); setSaid(null); };

  // Every meal of `r` is given the food `to` (migration 7130 `meal_food_merge`, a parent only), then the lists are read again.
  const mergeInto = (r: FoodsRow, to: string) =>
    startBusy(async () => {
      const { data, error } = await supabaseBrowser().rpc("meal_food_merge", { p_subject_id: merge, p_from: r.name, p_to: to });
      const res = data as { ok?: boolean; message?: string } | null;
      if (error || !res?.ok) { setSaid(res?.message ?? "Could not change it. Try again in a moment."); return; }
      setOpen(null); setSame("");
      router.refresh();
    });

  // The opened Foods row of a parent: "Same as…" the other foods, and once one is picked, the one button that does it.
  const sameAs = (r: FoodsRow) => (
    <div className="flex flex-col gap-2 pb-3">
      <select className="input" value={same} aria-label={`${r.name} is the same food as`} disabled={busy} onChange={(e) => { setSame(e.target.value); setSaid(null); }}>
        <option value="">Same as another food…</option>
        {foods.filter((f) => f.key !== r.key).map((f) => (
          <option key={f.key} value={f.name}>{f.name}</option>
        ))}
      </select>
      {same && (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => mergeInto(r, same)}>
          {`Call ${r.times === 1 ? "it" : `all ${r.times}`} ${same}`}
        </button>
      )}
      {said && <p className="text-sm text-[var(--danger)]" role="alert">{said}</p>}
    </div>
  );

  // Called as a function, not rendered as a component: see Activities.
  const row = (list: "a" | "f", r: FoodsRow, pill: string) => {
    const id = `${list}:${r.key}`;
    const shown = open === id;
    return (
      <div key={id} className="row flex-col items-stretch px-4 py-0">
        <button type="button" className="flex min-h-[48px] w-full items-center gap-3 py-3 text-left" aria-expanded={shown} onClick={() => toggle(id, shown)}>
          {/* The name is the family's own words: it may take a second line; its pill then sits under it. */}
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{r.name}</span>
            {r.pill && <span className={pill}>{r.pill}</span>}
          </span>
          {!COUNT_INSIDE[list] && <span className="muted shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums">{timesWords(r.times)}</span>}
        </button>
        {shown && (
          <p className="muted pb-3 text-sm">
            {[COUNT_INSIDE[list] ? timesWords(r.times) : null, r.refused ? `refused ${oftenWords(r.refused)}` : null, ...(r.tummy ?? []), `last ${r.last}`].filter(Boolean).join(" · ")}
          </p>
        )}
        {shown && list === "f" && merge && foods.length > 1 && sameAs(r)}
      </div>
    );
  };

  // The first rows, then the rest behind one row that opens where it stands (`details.row-fold`).
  const list = (kind: "a" | "f", rows: FoodsRow[], first: number, all: string, pill: string) => (
    <div className="card flex flex-col overflow-hidden p-0">
      {rows.slice(0, first).map((r) => row(kind, r, pill))}
      {rows.length > first && (
        <details className="row-fold">
          <summary className="row row-link px-4">
            <span className="flex-1 font-medium">{all}</span>
            <Icon name="forward" size={18} className="fold-chev muted" />
          </summary>
          {rows.slice(first).map((r) => row(kind, r, pill))}
        </details>
      )}
    </div>
  );

  return (
    <>
      {reactions.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="section-title">Reactions</h2>
          <nav aria-label="Reactions" className="card flex flex-col p-0">
            {reactions.map((r) => (
              <Link prefetch={false} key={r.id} href={`/baby/entry/${r.id}`} className="row row-link px-4">
                <span aria-hidden className="icon-disc tint-food shrink-0" style={{ width: 32, height: 32 }}>
                  <Icon name="bowl" size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium [overflow-wrap:anywhere]">{r.words}</span>
                  <span className="muted block text-sm">{r.when}</span>
                </span>
                <Icon name="forward" size={18} className="muted shrink-0" />
              </Link>
            ))}
            {/* The way to the Emergency card, drawn and worded as About her has it. */}
            <Link prefetch={false} href="/baby/emergency" className="row row-link px-4">
              <span className="flex w-8 shrink-0 justify-center text-[var(--danger)]">
                <Icon name="bell" size={20} />
              </span>
              <span className="flex-1 font-medium">Emergency</span>
              <Icon name="forward" size={18} className="muted shrink-0" />
            </Link>
          </nav>
        </section>
      )}
      {allergens.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="section-title">Allergens</h2>
          {list("a", allergens, ALLERGEN_ROWS, `All ${allergens.length} allergens`, "pill pill-warn")}
        </section>
      )}
      {foods.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="section-title">Foods</h2>
          {list("f", foods, FOOD_ROWS, `All ${foods.length} foods`, "pill")}
        </section>
      )}
    </>
  );
}
