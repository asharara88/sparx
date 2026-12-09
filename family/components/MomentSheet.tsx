"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Moment } from "@/lib/types";
import { fmtWhen } from "@/lib/time";
import { photoUrls } from "@/lib/photos";
import { apiFetch, supabaseBrowser } from "@/lib/supabase/client";
import { useMe } from "@/lib/me-context";
import { Sheet } from "./Sheet";

/**
 * A row of past photos in the day's list, opened: the photos, when they were taken and who
 * added them. Whoever added one, or a member who may edit the log, can delete it.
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
  const shown = items.filter((m) => !gone.has(m.id));
  return (
    <Sheet title={shown.length > 1 ? `${shown.length} photos` : "Photo"} onClose={onClose}>
      <ul className="flex flex-col gap-4">
        {shown.map((m) => (
          <li key={m.id} className="flex flex-col gap-1">
            <span className="block aspect-[4/3] w-full overflow-hidden rounded-xl bg-[var(--card-2)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {urls.get(m.path) && <img src={urls.get(m.path)} alt={`Photo from ${fmtWhen(m.taken_at, timezone)}`} className="h-full w-full object-contain" />}
            </span>
            <span className="flex min-h-[44px] items-center gap-2 text-sm">
              <span className="muted flex-1">{[fmtWhen(m.taken_at, timezone), m.by_name].filter(Boolean).join(" · ")}</span>
              {!me.preview && (canEdit || m.by === me.member.id) && (
                <button type="button" className="min-h-[44px] px-2 font-bold text-[var(--danger)]" disabled={busy} onClick={() => void remove(m.id)}>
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
