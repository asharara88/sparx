"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ageWords } from "@/lib/norms";
import { addProblem, canBringBack, canPutAway, MAX_CHILDREN, nameMatches, refusal, type PutAwayChild, type Sex } from "@/lib/children-form";

type Child = { id: string; name: string; birth_date: string | null; sex: string | null };
type Answer = { ok?: boolean; error?: string; message?: string } | null;

/**
 * Members, Children (parents only; the page sends anyone else back). The children in order, each
 * row a tap to put that child away once there are two or more; a short form to add one; the
 * put-away children, each a tap to bring back. After each change the page is drawn again, so
 * the switch on Home appears or goes with it. The database checks every rule again
 * (subject_add, subject_archive, subject_restore) and its words are the ones shown.
 */
export function ChildrenForm({ active, putAway, today }: { active: Child[]; putAway: PutAwayChild[]; today: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [born, setBorn] = useState("");
  const [sex, setSex] = useState<Sex | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [away, setAway] = useState<Child | null>(null);
  const [typed, setTyped] = useState("");
  const full = active.length >= MAX_CHILDREN;
  const ageOf = (c: { birth_date: string | null }) => (c.birth_date && c.birth_date <= today ? ageWords(c.birth_date, today) : null);

  async function call(act: "add" | "archive" | "restore", fn: string, args: Record<string, unknown>, done: (res: Answer) => string): Promise<boolean> {
    setBusy(true);
    setMsg(null);
    let res: Answer = null;
    let failed: unknown = null;
    try {
      const r = await supabaseBrowser().rpc(fn, args);
      res = r.data as Answer;
      failed = r.error;
    } catch (e) {
      failed = e ?? true;
    }
    setBusy(false);
    if (failed || !res?.ok) {
      setMsg({ ok: false, text: refusal(act, res, failed) });
      // A child put away or brought back on another phone: the list is drawn again.
      if (res?.error === "not_found") router.refresh();
      return false;
    }
    setMsg({ ok: true, text: done(res) });
    router.refresh();
    return true;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const problem = addProblem({ name, born, sex }, active, today);
    if (problem) return setMsg({ ok: false, text: problem });
    const n = name.trim();
    const ok = await call("add", "subject_add", { p_name: n, p_birth_date: born, p_sex: sex }, () => `${n} is added. The name at the top of Home now switches between the children.`);
    if (ok) {
      setName("");
      setBorn("");
      setSex(null);
    }
  }

  async function putAwayNow(e: React.FormEvent) {
    e.preventDefault();
    if (!away || busy || !nameMatches(typed, away.name)) return;
    const c = away;
    const ok = await call("archive", "subject_archive", { p_subject_id: c.id, p_name: typed.trim() }, () => `${c.name} is put away. The log is kept; bring ${c.name} back below.`);
    if (ok) {
      setAway(null);
      setTyped("");
    }
  }

  async function bringBack(c: PutAwayChild) {
    if (busy) return;
    await call("restore", "subject_restore", { p_subject_id: c.id }, () => `${c.name} is back.`);
  }

  const notice = msg && (
    <p role={msg.ok ? "status" : "alert"} className={`notice ${msg.ok ? "notice-ok" : "notice-danger"}`}>
      {msg.text}
    </p>
  );

  return (
    <>
      <ul className="card flex flex-col p-0" aria-label="Children">
        {active.map((c) => {
          const line = [c.sex, ageOf(c)].filter(Boolean).join(" · ");
          const body = (
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{c.name}</span>
              {line && <span className="muted block truncate text-sm">{line}</span>}
            </span>
          );
          return (
            <li key={c.id} className="row p-0">
              {canPutAway(active.length) ? (
                <button
                  type="button"
                  className="row-link flex w-full min-w-0 items-center gap-2 px-4 py-3 text-left"
                  aria-expanded={away?.id === c.id}
                  onClick={() => {
                    setAway(away?.id === c.id ? null : c);
                    setTyped("");
                    setMsg(null);
                  }}
                >
                  {body}
                  <span className="muted shrink-0 text-sm">Put away</span>
                </button>
              ) : (
                <div className="flex w-full min-w-0 items-center gap-2 px-4 py-3">{body}</div>
              )}
            </li>
          );
        })}
      </ul>

      {away && (
        <form onSubmit={putAwayNow} className="card flex flex-col gap-3 border border-[var(--danger)]" aria-label={`Put ${away.name} away`}>
          <h2 className="text-lg font-semibold">Put {away.name} away</h2>
          <p className="muted text-sm">
            {away.name}&apos;s log is kept. Nobody can log for {away.name} until a parent brings {away.name} back.
          </p>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Type {away.name} to confirm</span>
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={away.name} autoComplete="off" autoFocus />
          </label>
          {notice}
          <div className="flex gap-2">
            <button type="button" className="btn flex-1" onClick={() => { setAway(null); setTyped(""); setMsg(null); }}>
              Cancel
            </button>
            <button type="submit" className="btn btn-danger flex-1" disabled={busy || !nameMatches(typed, away.name)}>
              {busy ? "Putting away…" : "Put away"}
            </button>
          </div>
        </form>
      )}

      {!away && notice}

      {full ? (
        <p className="muted text-sm">A home can have up to {MAX_CHILDREN} children.</p>
      ) : (
        !away && (
          <form onSubmit={add} noValidate className="card flex flex-col gap-3" aria-label="Add a child">
            <h2 className="text-lg font-semibold">Add a child</h2>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Name</span>
              <input className="input" value={name} onChange={(e) => { setName(e.target.value); setMsg(null); }} autoComplete="off" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Born</span>
              <input className="input" type="date" value={born} onChange={(e) => { setBorn(e.target.value); setMsg(null); }} max={today} />
            </label>
            <div className="flex flex-col gap-1">
              <span className="font-semibold">Girl or boy</span>
              <div className="flex gap-2" role="group" aria-label="Girl or boy">
                {(["Girl", "Boy"] as const).map((s) => (
                  <button key={s} type="button" aria-pressed={sex === s} className="chip" onClick={() => setSex(sex === s ? null : s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Adding…" : name.trim() ? `Add ${name.trim()}` : "Add"}
            </button>
          </form>
        )
      )}

      {putAway.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Put away">
          <h2 className="muted px-1 text-sm font-semibold">Put away:</h2>
          <ul className="card flex flex-col p-0">
            {putAway.map((c) => (
              <li key={c.id} className="row p-0">
                <button
                  type="button"
                  className="row-link flex w-full min-w-0 items-center gap-2 px-4 py-3 text-left disabled:opacity-60"
                  disabled={busy || !canBringBack(active.length)}
                  onClick={() => bringBack(c)}
                >
                  <span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span>
                  <span className="shrink-0 text-sm font-medium text-[var(--accent)]">Bring back</span>
                </button>
              </li>
            ))}
          </ul>
          {!canBringBack(active.length) && <p className="muted px-1 text-sm">Put a child away first to bring one back: up to {MAX_CHILDREN} at a time.</p>}
        </section>
      )}
    </>
  );
}
