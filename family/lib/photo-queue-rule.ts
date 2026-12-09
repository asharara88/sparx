/**
 * What to do with a waiting photo after one try at sending it (lib/photo-queue.ts). Pure, so
 * the unit tests hold it: no "@/" imports.
 *
 *   done  the row is on the server: forget the photo on this phone.
 *   wait  try again later: no signal, a server hiccup, or the entry the photo belongs to has
 *         not arrived yet (both were saved with no signal; the entry goes first).
 *   drop  the server refused it for good (not allowed, the entry was deleted, six photos
 *         already): tell the member, erase the uploaded files, stop trying.
 */
export type PhotoStep = { step: "done" } | { step: "wait"; why: string } | { step: "drop"; message: string };

/** A photo waits at most this long for its entry or for a signal; after that it is given up, and said. */
export const PHOTO_GIVE_UP_MS = 7 * 24 * 60 * 60 * 1000;

export interface PhotoTry {
  /** The upload's error message, if the upload failed. */
  uploadError?: string | null;
  /** The call's transport error (no answer from the database), already judged transient or not. */
  rpcError?: { message: string; transient: boolean } | null;
  /** The function's own answer. */
  res?: { ok?: boolean; error?: string; message?: string } | null;
  /** How long the photo has been waiting, ms. */
  ageMs: number;
  /** A past photo of the child (child_photo_add): there is no entry to say is saved. */
  past?: boolean;
}

/** Storage says the file is already there: an earlier try uploaded it, then lost the signal. */
export function alreadyUploaded(message: string | null | undefined): boolean {
  return /already exists|duplicate|409/i.test(message ?? "");
}

const NETWORK = /fetch|network|load failed|timed? ?out|gateway|unavailable|offline|<html|5\d\d/i;

export function photoStep(t: PhotoTry): PhotoStep {
  const step = stepOf(t);
  // A past photo has no entry behind it: say only what happened to the photo.
  return t.past && step.step === "drop" ? { step: "drop", message: step.message.replace(" The entry itself is saved.", "") } : step;
}

function stepOf(t: PhotoTry): PhotoStep {
  const tooOld = t.ageMs > PHOTO_GIVE_UP_MS;
  const gaveUp = "A photo waited a week on this phone and could not be sent, so it was let go. The entry itself is saved.";
  if (t.uploadError && !alreadyUploaded(t.uploadError)) {
    if (NETWORK.test(t.uploadError)) return tooOld ? { step: "drop", message: gaveUp } : { step: "wait", why: "no signal" };
    // Refused by storage (not allowed to add photos, signed out for good): a retry will not change it.
    return { step: "drop", message: `A photo could not be added: ${t.uploadError}. The entry itself is saved.` };
  }
  if (t.rpcError) {
    if (t.rpcError.transient) return tooOld ? { step: "drop", message: gaveUp } : { step: "wait", why: "no answer" };
    return { step: "drop", message: `A photo could not be added: ${t.rpcError.message}. The entry itself is saved.` };
  }
  if (t.res?.ok) return { step: "done" };
  if (t.res?.error === "not_yet") return tooOld ? { step: "drop", message: gaveUp } : { step: "wait", why: "its entry has not arrived yet" };
  return { step: "drop", message: `A photo was not added${t.res?.message ? `: ${t.res.message}` : "."} The entry itself is saved.` };
}

/** Where a waiting photo's two files go: named by the photo's own id, so a retry writes the same files. */
export function photoPaths(home: string, id: string): { path: string; thumb: string } {
  return { path: `home-${home}/entries/${id}.jpg`, thumb: `home-${home}/entries/${id}.t.jpg` };
}

/**
 * The time a library photo offers for its entry, as an ISO instant, or null when it offers
 * none: the camera's own time when the file has one (with the camera's offset, or read as
 * this phone's wall clock when it wrote none), else the file's "last changed" time. A time in
 * the future, within two minutes of now (a photo just taken), or more than a year old is not
 * offered.
 */
export function offeredTime(exif: { wall: string; offset: string | null } | null, lastModified: number | null, now: number, wallToMs: (wall: string) => number): string | null {
  let ms: number | null = null;
  if (exif) ms = exif.offset ? Date.parse(`${exif.wall}${exif.offset}`) : wallToMs(exif.wall);
  else if (lastModified) ms = lastModified;
  if (ms == null || !Number.isFinite(ms)) return null;
  if (ms > now - 2 * 60_000 || ms < now - 366 * 24 * 60 * 60 * 1000) return null;
  return new Date(ms).toISOString();
}

/**
 * When a past photo was taken, as an ISO instant, or null: the camera's own time when the file
 * has one, else the file's "last changed" time when that is not just now (a phone that hands
 * the library over as fresh copies stamps them with the moment they were picked). Any age is
 * offered, as long as it is not in the future: the parent sees every date before saving.
 */
export function pastTime(exif: { wall: string; offset: string | null } | null, lastModified: number | null, now: number, wallToMs: (wall: string) => number): string | null {
  let ms: number | null = null;
  if (exif) ms = exif.offset ? Date.parse(`${exif.wall}${exif.offset}`) : wallToMs(exif.wall);
  if ((ms == null || !Number.isFinite(ms)) && lastModified && lastModified < now - 2 * 60_000) ms = lastModified;
  if (ms == null || !Number.isFinite(ms) || ms > now) return null;
  return new Date(ms).toISOString();
}
