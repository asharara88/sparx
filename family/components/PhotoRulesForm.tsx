"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { SheetRow } from "@/components/MemberForm";
import { defaultPhotoSave, defaultPhotoView, photoRules, photoRulesLine, type PhotoView } from "@/lib/photo-rules";
import type { Member } from "@/lib/types";

/** The member page's "Photos" row (a parent's, for anyone who is not a parent). */
export function PhotoRulesRow({ member }: { member: Member }) {
  return (
    <SheetRow label="Photos" hint={photoRulesLine(member)}>
      {(close) => <PhotoRulesForm member={member} onSaved={close} />}
    </SheetRow>
  );
}

const VIEWS: { id: PhotoView; label: string; hint: string }[] = [
  { id: "all", label: "Every photo", hint: "All of the log's and the past photos." },
  { id: "own_days", label: "The days they logged", hint: "Their own, and the photos of any day they logged something." },
];

/** Which photos this person sees, and whether the app offers them Save. */
function PhotoRulesForm({ member, onSaved }: { member: Member; onSaved: () => void }) {
  const router = useRouter();
  const start = photoRules(member);
  const [view, setView] = useState<PhotoView>(start.view);
  const [save, setSave] = useState(start.save);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const first = member.display_name.split(" ")[0];

  async function submit() {
    setBusy(true);
    setMsg(null);
    // The role's default is kept as "not set", so a later change of role brings its own default.
    const { data, error } = await supabaseBrowser().rpc("member_photo_rules_save", {
      p_member_id: member.id,
      p_view: view === defaultPhotoView(member.role_id) ? null : view,
      p_save: save === defaultPhotoSave(member.role_id) ? null : save,
    });
    setBusy(false);
    const res = data as { ok: boolean; message?: string } | null;
    if (error || !res?.ok) return setMsg(res?.message ?? "Could not save. Try again.");
    router.refresh();
    onSaved();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2" role="radiogroup" aria-label={`Which photos ${first} sees`}>
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={view === v.id}
            className={`flex items-center gap-3 rounded-[var(--radius-sm)] border px-4 py-3 text-start ${view === v.id ? "border-[var(--accent)]" : "border-[var(--line)]"}`}
            onClick={() => setView(v.id)}
          >
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{v.label}</span>
              <span className="muted block text-sm">{v.hint}</span>
            </span>
            <span aria-hidden className={`h-5 w-5 shrink-0 rounded-full border-2 ${view === v.id ? "border-[var(--accent)] bg-[var(--accent)] shadow-[inset_0_0_0_3px_var(--bg)]" : "border-[var(--line)]"}`} />
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Save to their phone</span>
          <span className="muted block text-sm">A phone can still keep what is on its screen.</span>
        </span>
        <div className="grid shrink-0 grid-cols-2 gap-1">
          <button type="button" className="chip" aria-pressed={save} onClick={() => setSave(true)}>
            Yes
          </button>
          <button type="button" className="chip" aria-pressed={!save} onClick={() => setSave(false)}>
            No
          </button>
        </div>
      </div>
      {msg && (
        <p role="status" className="notice notice-danger">
          {msg}
        </p>
      )}
      <button type="button" className="btn btn-primary btn-lg w-full" onClick={submit} disabled={busy}>
        {busy ? "Saving…" : "Save"}
      </button>
    </div>
  );
}
