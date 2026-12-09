"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { startPath } from "@/lib/start-code";

/**
 * Make a start code for a family, and see the last few (migration 7101). A new code is shown
 * once, here, with a way to send its link: the database keeps only its hash. The list (from the
 * page) says who each is for and where it stands; tapping a waiting one offers to cancel it
 * (DESIGN.md: a row opens its actions; it carries no button of its own).
 */
export function StartCodes({ rows }: { rows: { id: string; line: string; open: boolean }[] }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [made, setMade] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  // The waiting code whose row was tapped: its cancel shows under it, asked once more.
  const [open, setOpen] = useState<string | null>(null);

  async function make(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    setSent(null);
    const { data, error } = await supabaseBrowser().rpc("start_code_create", { p_note: note.trim() || null });
    const res = data as { ok: boolean; code?: string; message?: string } | null;
    setBusy(false);
    if (error || !res?.ok || !res.code) return setMsg(res?.message ?? error?.message ?? "Could not make a code.");
    setMade(res.code);
    setNote("");
    router.refresh();
  }

  async function send() {
    if (!made) return;
    const url = `${window.location.origin}${startPath(made)}`;
    const text = `Start your home on elnunu: ${url} (start code ${made})`;
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> };
    try {
      if (nav.share) {
        await nav.share({ title: "Start your home on elnunu", text, url });
        setSent("Sent.");
      } else {
        await navigator.clipboard.writeText(text);
        setSent("Copied. Paste it to them.");
      }
    } catch {
      // The share sheet was closed, or the clipboard refused: show the link itself.
      setSent(url);
    }
  }

  async function cancel(id: string) {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabaseBrowser().rpc("start_code_cancel", { p_id: id });
    const res = data as { ok: boolean; message?: string } | null;
    setBusy(false);
    if (error || !res?.ok) return setMsg(res?.message ?? error?.message ?? "Could not cancel it.");
    setOpen(null);
    router.refresh();
  }

  return (
    <>
      <form onSubmit={make} className="card flex flex-col gap-3">
        <p>Each code starts one home. It works for seven days.</p>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Who is it for?</span>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} autoComplete="off" />
        </label>
        {msg && (
          <p className="notice notice-danger" role="alert">
            {msg}
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "One moment…" : "Make a start code"}
        </button>
      </form>
      {made && (
        <div className="card flex flex-col gap-3" role="status">
          <p className="text-center font-mono text-2xl font-bold tracking-wider">{made}</p>
          <p>Send it now: it is not shown again.</p>
          <button type="button" className="btn btn-primary" onClick={send}>
            Send the link
          </button>
          {sent && <p className={`notice ${sent.startsWith("http") ? "" : "notice-ok"} break-all text-sm`}>{sent}</p>}
        </div>
      )}
      {rows.length ? (
        <ul className="card flex flex-col p-0">
          {rows.map((r) =>
            r.open ? (
              <li key={r.id} className="row flex-col px-4">
                <button type="button" className="row-link w-full text-left" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                  {r.line}
                </button>
                {open === r.id && (
                  <button type="button" className="btn btn-danger" onClick={() => cancel(r.id)} disabled={busy}>
                    {busy ? "One moment…" : "Cancel this code"}
                  </button>
                )}
              </li>
            ) : (
              <li key={r.id} className="row px-4">
                {r.line}
              </li>
            ),
          )}
        </ul>
      ) : (
        <p className="muted">No codes yet.</p>
      )}
    </>
  );
}
