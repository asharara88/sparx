"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { exifTakenAt } from "@/lib/jpeg";
import { HOME_HEADER } from "@/lib/home-cookie";
import { currentOwner, getQueueHome, isTransient } from "@/lib/offline";
import { downscale } from "@/lib/photos";
import { alreadyUploaded, offeredTime, pastTime, photoPaths, photoStep } from "@/lib/photo-queue-rule";

/**
 * Photos waiting to be sent, kept on this phone (IndexedDB: localStorage, where the entry
 * queue lives, cannot hold pictures). A log entry is never held up by its photo: the entry is
 * saved (or queued) first, the photo is put here, and it goes up in the background, now and
 * again whenever the entry queue is flushed (OfflineFlusher), until the server has its row.
 *
 * What is kept is the REDRAWN photo and its small picture (lib/photos.ts), never the file
 * the camera wrote: nothing that says where it was taken is stored, here or anywhere.
 */
const BUCKET = "photos";
const DB = "elnunu-photos";
const STORE = "waiting";
const EVENT = "elnunu-photo-queue";
const FAILED_KEY = "elnunu.photos.failed";
/** Fired on window each time a photo's row reaches the server. */
export const SENT_EVENT = "elnunu-photo-sent";
export const THUMB_SIDE = 320;

export interface WaitingPhoto {
  /** Names the two files, so a retry writes the same ones. */
  id: string;
  owner: string | null;
  home: string;
  /** The entry, by its id when the server has it, else by the client id it was saved with. */
  entry_id: string | null;
  client_id: string | null;
  /** A past photo of this child, with no entry (child_photo_add). Absent on photos kept before it existed. */
  subject_id?: string | null;
  full: Blob;
  thumb: Blob | null;
  taken_at: string | null;
  ocr_text: string | null;
  queued_at: string;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("no storage"));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("no storage"));
    req.onblocked = () => reject(new Error("no storage"));
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error ?? new Error("no storage"));
      t.onabort = () => reject(t.error ?? new Error("no storage"));
    });
  } finally {
    db.close();
  }
}

function changed() {
  try {
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* not in a browser */
  }
}

/** Called when the waiting photos or the refused ones change. */
export function onPhotoQueueChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

/** The photos waiting on this phone (every owner's when `owner` is undefined). Empty when the phone keeps none. */
export async function waitingPhotos(owner?: string | null): Promise<WaitingPhoto[]> {
  try {
    const all = await tx<WaitingPhoto[]>("readonly", (s) => s.getAll() as IDBRequest<WaitingPhoto[]>);
    return (owner === undefined ? all : all.filter((p) => p.owner === null || p.owner === owner)).sort((a, b) => a.queued_at.localeCompare(b.queued_at));
  } catch {
    return [];
  }
}

/** What the server refused, for the banner: said once, then dismissed by the member. */
export function refusedPhotos(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(FAILED_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}
export function dismissRefusedPhotos() {
  try {
    localStorage.removeItem(FAILED_KEY);
  } catch {
    /* nothing kept */
  }
  changed();
}
function refuse(message: string) {
  try {
    localStorage.setItem(FAILED_KEY, JSON.stringify([...refusedPhotos(), message].slice(-5)));
  } catch {
    /* nothing kept */
  }
}

/**
 * The time a photo chosen from the library offers for its entry (ISO), or null: read from
 * the original file on the phone, before it is redrawn. The member confirms it; it is never
 * applied on its own.
 */
export async function photoOwnTime(file: File): Promise<string | null> {
  return offeredTime(await cameraTime(file), file.lastModified || null, Date.now(), (wall) => new Date(wall).getTime());
}

/** When a photo picked as a past photo was taken (ISO), or null: any age, never the future. The parent sees and can change it. */
export async function photoPastTime(file: File): Promise<string | null> {
  return pastTime(await cameraTime(file), file.lastModified || null, Date.now(), (wall) => new Date(wall).getTime());
}

async function cameraTime(file: File): Promise<ReturnType<typeof exifTakenAt>> {
  try {
    // The camera's block is near the start; a phone photo's first 256 kB always holds it.
    return exifTakenAt(new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer()));
  } catch {
    return null;
  }
}

export const NOT_KEPT = "This phone could not keep the photo to send it. The entry itself is saved; open it to add the photo again.";

/**
 * Keep a photo for an entry and start sending it. Resolves as soon as the photo is safely on
 * this phone (redrawn first): the caller never waits for the upload. Throws CANNOT_READ
 * (lib/photos.ts) for a file the phone cannot redraw, NOT_KEPT when the phone has no room.
 */
export async function queuePhoto(supabase: SupabaseClient, input: { file: Blob; entryId?: string | null; clientId?: string | null; subjectId?: string | null; takenAt?: string | null; ocrText?: string | null; home?: string | null }): Promise<void> {
  const home = input.home ?? getQueueHome();
  if (!home || (!input.entryId && !input.clientId && !input.subjectId)) throw new Error(NOT_KEPT);
  const full = await downscale(input.file);
  // The small picture is drawn from the redrawn photo. A phone that cannot draw it sends the photo without one.
  let thumb: Blob | null = null;
  try {
    thumb = await downscale(full, THUMB_SIDE);
  } catch {
    thumb = null;
  }
  const row: WaitingPhoto = {
    id: crypto.randomUUID(),
    owner: await currentOwner(supabase),
    home,
    entry_id: input.entryId ?? null,
    client_id: input.clientId ?? null,
    subject_id: input.entryId || input.clientId ? null : input.subjectId ?? null,
    full,
    thumb,
    // A library photo's own time, else now (a photo just taken).
    taken_at: input.takenAt ?? (input.file instanceof File ? await photoOwnTime(input.file) : null) ?? new Date().toISOString(),
    ocr_text: input.ocrText ?? null,
    queued_at: new Date().toISOString(),
  };
  try {
    await tx("readwrite", (s) => s.put(row));
  } catch {
    throw new Error(NOT_KEPT);
  }
  changed();
  void flushPhotos(supabase);
}

let flushing: Promise<{ sent: number; dropped: number }> | null = null;

/** Send what is waiting, oldest first; one pass at a time. Safe to call often. */
export function flushPhotos(supabase: SupabaseClient): Promise<{ sent: number; dropped: number }> {
  if (!flushing) flushing = flushOnce(supabase).finally(() => { flushing = null; });
  return flushing;
}

async function flushOnce(supabase: SupabaseClient): Promise<{ sent: number; dropped: number }> {
  const out = { sent: 0, dropped: 0 };
  if (typeof navigator !== "undefined" && navigator.onLine === false) return out;
  const owner = await currentOwner(supabase);
  if (!owner) return out;
  const home = getQueueHome();
  // A photo goes up while the phone shows the home it was taken in: storage reads the home
  // from the page, so one taken in another home waits until that home is on screen again.
  const mine = (await waitingPhotos(owner)).filter((p) => p.home === home);
  for (const p of mine) {
    const { path, thumb } = photoPaths(p.home, p.id);
    const ageMs = Date.now() - Date.parse(p.queued_at);
    // Each file: sent, or already there from an earlier try that then lost the signal.
    let uploadError: string | null = null;
    try {
      for (const [name, blob] of [[path, p.full], [thumb, p.thumb]] as const) {
        if (!blob || uploadError) continue;
        const up = await supabase.storage.from(BUCKET).upload(name, blob, { contentType: "image/jpeg", upsert: false });
        if (up.error && !alreadyUploaded(up.error.message)) uploadError = up.error.message || "Failed to fetch";
      }
    } catch (e) {
      uploadError = e instanceof Error && e.message ? e.message : "Failed to fetch";
    }
    let step: ReturnType<typeof photoStep> | null = null;
    const past = !!p.subject_id;
    if (uploadError) step = photoStep({ uploadError, ageMs, past });
    if (!step) {
      const { data, error } = await (past
        ? supabase.rpc("child_photo_add", { p_subject_id: p.subject_id, p_path: path, p_thumb_path: p.thumb ? thumb : null, p_taken_at: p.taken_at })
        : supabase.rpc("entry_photo_add", { p_entry_id: p.entry_id, p_client_id: p.entry_id ? null : p.client_id, p_path: path, p_thumb_path: p.thumb ? thumb : null, p_taken_at: p.taken_at, p_ocr_text: p.ocr_text })
      ).setHeader(HOME_HEADER, p.home);
      step = photoStep({ rpcError: error ? { message: error.message, transient: isTransient(error) } : null, res: data as { ok?: boolean; error?: string; message?: string } | null, ageMs, past });
    }
    if (step.step === "wait") {
      // No signal stops the pass; a photo waiting for its entry lets the others go.
      if (step.why !== "its entry has not arrived yet") break;
      continue;
    }
    if (step.step === "drop") {
      refuse(step.message);
      out.dropped += 1;
      // The files may be up with no row holding them. A member cannot delete from storage, so the
      // database lists them and the daily job erases them (best effort: a miss leaves two small files).
      void Promise.resolve(supabase.rpc("entry_photo_discard", { p_path: path, p_thumb_path: p.thumb ? thumb : null }).setHeader(HOME_HEADER, p.home)).catch(() => undefined);
    } else {
      out.sent += 1;
      // The screen under the member may show the entry: tell it a photo has arrived (OfflineFlusher refreshes the page).
      try {
        window.dispatchEvent(new Event(SENT_EVENT));
      } catch {
        /* not in a browser */
      }
    }
    try {
      await tx("readwrite", (s) => s.delete(p.id));
    } catch {
      /* it will be tried again, and the server answers "again" */
    }
    changed();
  }
  return out;
}
