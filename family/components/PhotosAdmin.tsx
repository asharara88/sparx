"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, supabaseBrowser } from "@/lib/supabase/client";
import { useMe } from "@/lib/me-context";
import { ConsentSheet, ConsentWords, forgetConsent } from "./PhotoConsent";

/**
 * The parent's controls for the home's photos on the log (migration 7100): how many there
 * are, download them, delete them all, and, while the consent switch is on, the home's
 * agreement and its withdrawal. Deleting is a word and a second tap (DESIGN.md, rule 8).
 */
export function PhotosAdmin({ count, parts, consentOn, agreed, agreedLine, readOnly }: { count: number; parts: number; consentOn: boolean; agreed: boolean; agreedLine: string | null; readOnly: boolean }) {
  const router = useRouter();
  // The links name the home this page shows: a plain link carries only the device's cookie, which another tab may have moved.
  const home = useMe().household.id;
  const [confirm, setConfirm] = useState<"delete" | "withdraw" | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [words, setWords] = useState(false);

  async function removeAll(withdraw: boolean) {
    const which = withdraw ? "withdraw" : "delete";
    if (confirm !== which) return setConfirm(which);
    setBusy(true);
    setMsg(null);
    setBad(null);
    const { data, error } = await supabaseBrowser().rpc("photos_delete_all", { p_withdraw: withdraw });
    const res = data as { ok: boolean; message?: string; removed?: number } | null;
    if (error || !res?.ok) {
      setBusy(false);
      setConfirm(null);
      return setBad(res?.message ?? error?.message ?? "Could not delete the photos.");
    }
    // The photos are gone from every screen now; this erases the files themselves and says how that went.
    let files = "Their files are erased by tonight's clean-up.";
    try {
      const r = (await (await apiFetch("/api/photos/purge", { method: "POST" })).json()) as { ok?: boolean; waiting?: number | null };
      if (r.ok && r.waiting === 0) files = "Their files are erased.";
      else if (r.ok && typeof r.waiting === "number") files = `${r.waiting} ${r.waiting === 1 ? "file" : "files"} could not be erased yet; tonight's clean-up tries again.`;
    } catch {
      // The daily job erases them; the sentence above already says so.
    }
    setBusy(false);
    setConfirm(null);
    if (withdraw) forgetConsent();
    const n = res.removed ?? 0;
    setMsg(`${withdraw ? "Agreement withdrawn. " : ""}${n === 0 ? "There were no photos to delete." : `${n} ${n === 1 ? "photo" : "photos"} deleted. ${files}`}`);
    router.refresh();
  }

  return (
    <>
      <section className="card flex flex-col gap-3">
        <p>
          <span className="text-3xl font-bold tabular-nums">{count}</span> <span className="muted">{count === 1 ? "photo on the log" : "photos on the log"}</span>
        </p>
        <p className="muted text-sm">Photos on entries: the day's log, Firsts and the story. Profile pictures and photos in the family chat are not counted here.</p>
        {count > 0 &&
          (parts === 1 ? (
            <a className="btn btn-primary" href={`/api/photos/export?home=${home}`} download>
              Download all photos
            </a>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="font-semibold">Download all photos, in {parts} files</p>
              <div className="flex flex-wrap gap-2">
                {Array.from({ length: parts }, (_, i) => (
                  <a key={i} className="chip" href={`/api/photos/export?home=${home}&part=${i + 1}`} download>
                    File {i + 1}
                  </a>
                ))}
              </div>
            </div>
          ))}
      </section>

      {consentOn && (
        <section className="card flex flex-col gap-3">
          <h2 className="font-semibold">The home&rsquo;s agreement</h2>
          {agreed ? <p>{agreedLine}</p> : <p>Nobody has agreed yet. Until a parent does, no new photo can be added to the log. Photos already there stay.</p>}
          <button type="button" className="self-start font-semibold text-[var(--accent)]" aria-expanded={words} onClick={() => setWords(!words)}>
            {words ? "Hide the wording" : "Read the wording"}
          </button>
          {words && <ConsentWords />}
          {!agreed && !readOnly && (
            <button type="button" className="btn btn-primary" onClick={() => setSheet(true)}>
              Read and agree
            </button>
          )}
        </section>
      )}

      {msg && (
        <p role="status" className="notice">
          {msg}
        </p>
      )}
      {bad && (
        <p role="alert" className="notice notice-danger">
          {bad}
        </p>
      )}

      {!readOnly && (
        <section className="flex flex-col items-start gap-1">
          <button type="button" className="min-h-[44px] px-2 font-bold text-[var(--danger)]" disabled={busy} onClick={() => void removeAll(false)}>
            {confirm === "delete" ? `Tap again to delete ${count === 1 ? "the photo" : `all ${count} photos`}` : "Delete all photos"}
          </button>
          {consentOn && agreed && (
            <button type="button" className="min-h-[44px] px-2 font-bold text-[var(--danger)]" disabled={busy} onClick={() => void removeAll(true)}>
              {confirm === "withdraw" ? "Tap again: withdraw and delete all photos" : "Withdraw the agreement and delete all photos"}
            </button>
          )}
          <p className="muted px-2 text-sm">Deleting cannot be undone. Download the photos first if you want to keep them.</p>
        </section>
      )}
      {sheet && (
        <ConsentSheet
          onClose={() => setSheet(false)}
          onDone={() => {
            setSheet(false);
            router.refresh();
          }}
        />
      )}
    </>
  );
}
