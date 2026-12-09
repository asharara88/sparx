"use client";
import { supabaseBrowser } from "@/lib/supabase/client";
import { isClean, jpegMeta, stripJpeg } from "@/lib/jpeg";

const BUCKET = "photos";

/** Said when a photo cannot be redrawn: it is not uploaded as it is, because the file itself may say where it was taken. */
export const CANNOT_READ = "This photo could not be read on this phone, so it was not added. Try taking it with the camera, or choose a JPEG.";

/**
 * Redraw a photo before upload, every time and whatever its size: longest side 1600px, JPEG.
 * The redrawn file holds the picture and nothing else. What the camera wrote into the
 * original (where it was taken, when, on which phone, a second picture or a clip after the
 * end) never reaches storage; lib/jpeg.ts checks the result, and strips it should a browser
 * ever write any of it back. A 4 MB camera shot becomes about 300 KB on the way. A file the
 * phone cannot draw is refused (CANNOT_READ), never sent as it is.
 */
export async function downscale(file: Blob, maxSide = 1600): Promise<Blob> {
  let blob: Blob | null = null;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext("2d");
    if (ctx) {
      // A see-through picture (a PNG screenshot) on white, not on JPEG's black.
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    }
    bmp.close?.();
  } catch {
    blob = null;
  }
  if (!blob || blob.type !== "image/jpeg") throw new Error(CANNOT_READ);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const meta = jpegMeta(bytes);
  if (!meta.jpeg) throw new Error(CANNOT_READ);
  if (isClean(meta)) return blob;
  const stripped = stripJpeg(bytes);
  if (!stripped || !isClean(jpegMeta(stripped))) throw new Error(CANNOT_READ);
  return new Blob([stripped as BlobPart], { type: "image/jpeg" });
}

let homeId: Promise<string> | null = null;

/** The signed-in member's home, asked once per page load: photos live in the home's own folder. */
function myHome(): Promise<string> {
  if (homeId) return homeId;
  const p: Promise<string> = supabaseBrowser()
    .rpc("me")
    .then(({ data }: { data: unknown }) => {
      const id = (data as { ok?: boolean; household?: { id?: string } } | null)?.household?.id;
      if (!id) {
        homeId = null;
        throw new Error("Sign in again before adding a photo.");
      }
      return id;
    });
  homeId = p;
  return p;
}

/** Upload a photo from a file input. Returns the storage path to keep on the row. */
export async function uploadPhoto(file: File, folder: "entries" | "subjects" | "members" | "chat"): Promise<string> {
  const home = await myHome();
  const blob = await downscale(file);
  const path = `home-${home}/${folder}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabaseBrowser().storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error(error.message);
  return path;
}

const signed = new Map<string, { url: string; until: number }>();

/**
 * Short-lived URLs for many photos in one request (a day's list signs all its small pictures
 * at once), remembered for the page so a list that re-renders asks nothing again. A path
 * that could not be signed (the file is gone, or not this member's to see) is left out.
 */
export async function photoUrls(paths: string[]): Promise<Map<string, string>> {
  const now = Date.now();
  const out = new Map<string, string>();
  const ask: string[] = [];
  for (const p of new Set(paths)) {
    const hit = signed.get(p);
    if (hit && hit.until > now + 60_000) out.set(p, hit.url);
    else ask.push(p);
  }
  if (ask.length) {
    const { data } = await supabaseBrowser().storage.from(BUCKET).createSignedUrls(ask, 60 * 60);
    for (const d of (data ?? []) as { path: string | null; signedUrl: string | null; error: string | null }[]) {
      if (!d.path || !d.signedUrl || d.error) continue;
      signed.set(d.path, { url: d.signedUrl, until: now + 60 * 60_000 });
      out.set(d.path, d.signedUrl);
    }
  }
  return out;
}

/** A short-lived URL to show a private photo. */
export async function photoUrl(path: string): Promise<string | null> {
  const { data } = await supabaseBrowser().storage.from(BUCKET).createSignedUrl(path, 60 * 60);
  return data?.signedUrl ?? null;
}

/**
 * Save a photo to this phone (migration 7140 says who is offered this): the phone's own share
 * sheet where it takes files (Save Image), else a download. True when done or closed by the
 * person; false when the photo could not be fetched.
 */
export async function savePhoto(path: string, name: string, url?: string): Promise<boolean> {
  try {
    const src = url ?? (await photoUrl(path));
    if (!src) return false;
    const res = await fetch(src);
    if (!res.ok) return false;
    const blob = await res.blob();
    if (blob.type && !blob.type.startsWith("image/")) return false;
    const file = new File([blob], name, { type: blob.type || "image/jpeg" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
      return true;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    return true;
  } catch (e) {
    // Closing the share sheet is not a failure.
    return (e as Error)?.name === "AbortError";
  }
}
