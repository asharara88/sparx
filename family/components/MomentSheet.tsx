"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Moment } from "@/lib/types";
import { fmtWhen } from "@/lib/time";
import { photoUrls, savePhoto } from "@/lib/photos";
import { apiFetch, supabaseBrowser } from "@/lib/supabase/client";
import { useMe } from "@/lib/me-context";
import { photoRules } from "@/lib/photo-rules";
import { Sheet } from "./Sheet";

/**
 * A row of past photos in the day's list, opened: the photos, when they were taken and who
 * added them. Whoever added one, or a member who may edit the log, can delete it. Save is
 * offered to whoever a parent lets save (migration 7140; the role decides by default).
 */
export function MomentSheet({ items, timezone, canEdit, onClose }: { items: Moment[]; timezone: string; canEdit: boolean; onClose: () => void }) {
  const me = useMe();
  const router = useRouter();
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ id: string; text: string } | null>(null);
  // Delete asks with a second tap, as an entry's does (DESIGN.md, rule 8).
  const [armed, setArmed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const maySave = photoRules(me.member).save;
  useEffect(() => {
    let live = true;
    void photoUrls(items.map((m) => m.path)).then((u) => { if (live) setUrls(u); }).catch(() => undefined);
    return () => { live = false; };
  }, [items]);
  async function remove(id: string) {
    if (armed !== id) return setArmed(id);
    setArmed(null);
    setMsg(null);
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc("attachment_remove", { p_id: id });
    setBusy(false);
    const res = data as { ok: boolean; message?: string } | null;
    if (error || !res?.ok) return setMsg({ id, text: res?.message ?? error?.message ?? "Could not delete the photo." });
    // The row is marked; the file is erased now (the daily job tries again if this does not get through).
    void apiFetch("/api/photos/purge", { method: "POST" }).catch(() => undefined);
    setGone((g) => new Set(g).add(id));
    router.refresh();
    // The last one gone: nothing is left to show.
    if (items.filter((m) => !gone.has(m.id) && m.id !== id).length === 0) onClose();
  }
  async function keep(m: Moment) {
    setMsg(null);
    if (!(await savePhoto(m.path, `elnunu-${m.taken_at.slice(0, 10)}.jpg`, urls.get(m.path)))) setMsg({ id: m.id, text: "Could not save the photo." });
  }
  const shown = items.filter((m) => !gone.has(m.id));
  return (
    <Sheet title={shown.length > 1 ? `${shown.length} photos` : "Photo"} onClose={onClose}>
      <ul className="flex flex-col gap-5">
        {shown.map((m) => (
          <li key={m.id} className="flex flex-col gap-1.5">
            <PhotoFrame src={urls.get(m.path)} alt={`Photo from ${fmtWhen(m.taken_at, timezone)}`} />
            <span className="flex min-h-[44px] items-center gap-2 text-sm">
              <span className="muted flex-1">{[fmtWhen(m.taken_at, timezone), m.by_name].filter(Boolean).join(" · ")}</span>
              {maySave && (
                <button type="button" className="muted min-h-[44px] px-2 font-semibold" disabled={!urls.get(m.path)} onClick={() => void keep(m)}>
                  Save
                </button>
              )}
              {!me.preview && (canEdit || m.by === me.member.id) && (
                <button type="button" className={`min-h-[44px] px-2 font-semibold ${armed === m.id ? "text-[var(--danger)]" : "muted"}`} disabled={busy} onClick={() => void remove(m.id)}>
                  {armed === m.id ? "Tap again to delete" : "Delete"}
                </button>
              )}
            </span>
            {msg?.id === m.id && <p className="text-sm text-[var(--danger)]" role="alert">{msg.text}</p>}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/**
 * One photo at its own shape, framed like a card (BRAND.md: calm, nothing loud). A 4:3 space
 * holds the place until the picture has loaded, so the sheet does not jump, and stays a quiet
 * placeholder if it never does (no broken-image mark, no alt text in a sliver).
 */
function PhotoFrame({ src, alt }: { src: string | undefined; alt: string }) {
  const [shown, setShown] = useState<string | null>(null);
  const ready = !!src && shown === src;
  return (
    <span className={`relative block w-full overflow-hidden rounded-[var(--radius)] bg-[var(--card-2)] shadow-[var(--shadow)] ${ready ? "" : "aspect-[4/3]"}`}>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          decoding="async"
          onLoad={() => setShown(src)}
          className={ready ? "block h-auto max-h-[70vh] w-full object-cover" : "absolute inset-0 h-full w-full object-cover opacity-0"}
        />
      )}
    </span>
  );
}
