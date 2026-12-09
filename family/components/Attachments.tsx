"use client";
import { useEffect, useState } from "react";
import type { Attachment } from "@/lib/types";
import { apiFetch, supabaseBrowser } from "@/lib/supabase/client";
import { savePhoto, uploadPhoto } from "@/lib/photos";
import { photoRules } from "@/lib/photo-rules";
import { useMe } from "@/lib/me-context";
import { flushPhotos, queuePhoto } from "@/lib/photo-queue";
import { Photo } from "./Photo";
import { PhotoPicker } from "./PhotoPicker";
import { PhotoGate } from "./PhotoConsent";

/** Photos on an entry, ticket, asset or profile; add one with optional text read off it. */
export function Attachments({
  module,
  table,
  entityId,
  folder,
  canAdd,
  withText = true,
  title = "Photos",
}: {
  module: string;
  table: "care_entries" | "care_subjects";
  entityId: string;
  folder: "entries" | "subjects";
  canAdd: boolean;
  withText?: boolean;
  title?: string;
}) {
  const [items, setItems] = useState<Attachment[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // Save is offered to whoever a parent lets save (migration 7140; the role decides by default).
  const maySave = photoRules(useMe().member).save;

  async function load() {
    const { data } = await supabaseBrowser().rpc("attachments_list", { p_table: table, p_entity_id: entityId });
    setItems(((data as { attachments?: Attachment[] })?.attachments ?? []) as Attachment[]);
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityId]);

  async function add() {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      if (table === "care_entries") {
        // A log photo goes the one way they all go (lib/photo-queue.ts): redrawn, with its small
        // picture, kept on the phone until the server has it. With a signal that is a moment.
        const supabase = supabaseBrowser();
        await queuePhoto(supabase, { file, entryId: entityId, ocrText: text || null });
        const { sent } = await flushPhotos(supabase);
        setFile(null);
        setText("");
        if (sent === 0) setMsg("The photo is kept on this phone and will be sent when there is a signal.");
        await load();
        return;
      }
      const path = await uploadPhoto(file, folder);
      const { data, error } = await supabaseBrowser().rpc("attachment_add", { p_module: module, p_table: table, p_entity_id: entityId, p_path: path, p_caption: null, p_ocr_text: text || null });
      const res = data as { ok: boolean; message?: string } | null;
      if (error || !res?.ok) throw new Error(res?.message ?? error?.message ?? "Could not add the photo.");
      setFile(null);
      setText("");
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not add the photo.");
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    if (!confirm("Remove this photo?")) return;
    setMsg(null);
    const { data, error } = await supabaseBrowser().rpc("attachment_remove", { p_id: id });
    const res = data as { ok: boolean; message?: string } | null;
    if (error || !res?.ok) return setMsg(res?.message ?? error?.message ?? "Could not remove the photo.");
    // The row is marked; the file is erased now (the daily job tries again if this does not get through).
    void apiFetch("/api/photos/purge", { method: "POST" }).catch(() => undefined);
    await load();
  }

  return (
    <section className="card">
      <h2 className="font-semibold">{title}</h2>
      {items.length > 0 && (
        <ul className="mt-2 grid grid-cols-3 gap-2">
          {items.map((a) => (
            <li key={a.id}>
              <button type="button" className="block w-full" onClick={() => setOpen(open === a.id ? null : a.id)} aria-label={a.caption ?? "Photo"}>
                <Photo path={a.path} alt={a.caption ?? ""} className="aspect-square w-full" />
              </button>
              {open === a.id && (
                <div className="mt-1 text-sm">
                  {a.ocr_text && <p className="muted whitespace-pre-wrap">{a.ocr_text.slice(0, 300)}</p>}
                  <span className="flex gap-4">
                    {maySave && (
                      <button type="button" className="underline" onClick={async () => { setMsg(null); if (!(await savePhoto(a.path, `elnunu-${a.created_at.slice(0, 10)}.jpg`))) setMsg("Could not save the photo."); }}>
                        Save
                      </button>
                    )}
                    <button type="button" className="underline" onClick={() => remove(a.id)}>
                      Remove
                    </button>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <div className="mt-3 flex flex-col gap-2">
          {/* A photo on the log waits for the home's consent while that switch is on; a profile picture does not. */}
          {table === "care_entries" ? (
            <PhotoGate disabled={busy}>
              <PhotoPicker library label="Add a photo" file={file} onFile={setFile} withText={withText} onText={setText} disabled={busy} />
            </PhotoGate>
          ) : (
            <PhotoPicker label="Add a photo" file={file} onFile={setFile} withText={withText} onText={setText} disabled={busy} />
          )}
          {text && <p className="muted max-h-24 overflow-auto whitespace-pre-wrap text-sm">{text}</p>}
          {file && (
            <button type="button" className="btn btn-primary" onClick={add} disabled={busy}>
              {busy ? "Saving…" : "Save photo"}
            </button>
          )}
        </div>
      )}
      {/* Outside the add form: a failed remove is said to someone who cannot add, too. */}
      {msg && (
        <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
          {msg}
        </p>
      )}
    </section>
  );
}
