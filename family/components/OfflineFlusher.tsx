"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dismissFailed, failedLine, flushQueue, onQueueChange, readFailed, readQueue, waitingNames } from "@/lib/offline";
import { dismissRefusedPhotos, flushPhotos, onPhotoQueueChange, refusedPhotos, SENT_EVENT, waitingPhotos } from "@/lib/photo-queue";

/**
 * Sends queued entries when the phone is back online, shows how many are waiting,
 * and shows the ones the server refused (they are never dropped quietly). Photos waiting
 * for their entries go after them, the same way (lib/photo-queue.ts): the entries first,
 * so a photo taken with no signal finds its entry there.
 */
export function OfflineFlusher() {
  const [pending, setPending] = useState(0);
  // The children the waiting entries name: only entries made in a home with two or more carry one.
  const [who, setWho] = useState<string[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [photos, setPhotos] = useState(0);
  const [photosRefused, setPhotosRefused] = useState<string[]>([]);
  const [online, setOnline] = useState(true);
  // The signed-in user; undefined until the session is read (then every owner's rows show).
  const [owner, setOwner] = useState<string | null | undefined>(undefined);
  const router = useRouter();

  useEffect(() => {
    const supabase = supabaseBrowser();
    let owner: string | null | undefined;
    const refresh = () => {
      const waiting = readQueue(owner);
      setPending(waiting.length);
      setWho(waitingNames(waiting));
      setFailed(readFailed(owner).map(failedLine));
      setPhotosRefused(refusedPhotos());
      // Read from the phone's own store: no request. A photo being sent right now is not "waiting" to the eye,
      // so the line shows only while the phone is offline or a photo has waited more than a minute.
      void waitingPhotos(owner).then((w) => setPhotos(w.filter((p) => !navigator.onLine || Date.now() - Date.parse(p.queued_at) > 60_000).length));
    };
    const flush = async () => {
      setOnline(navigator.onLine);
      if (!navigator.onLine) return;
      let sent = 0;
      if (readQueue(owner).length > 0) sent = (await flushQueue(supabase)).sent;
      // Entries first, then their photos. With nothing waiting this reads the phone's store and asks the server nothing.
      const shots = (await waitingPhotos(owner)).length > 0 ? await flushPhotos(supabase) : { sent: 0, dropped: 0 };
      refresh();
      if (sent > 0 || shots.sent > 0) router.refresh();
    };
    void supabase.auth.getSession().then(({ data }: { data: { session: { user: { id: string } } | null } }) => {
      owner = data.session?.user.id ?? null;
      setOwner(owner);
      refresh();
      void flush();
    });
    refresh();
    const unsubscribe = onQueueChange(refresh);
    const unsubscribePhotos = onPhotoQueueChange(refresh);
    // A photo sent in the background has reached the server: the list under the member shows it.
    const photoSent = () => router.refresh();
    window.addEventListener(SENT_EVENT, photoSent);
    window.addEventListener("online", flush);
    const offline = () => setOnline(false);
    window.addEventListener("offline", offline);
    const t = setInterval(flush, 30_000);
    return () => {
      window.removeEventListener("online", flush);
      window.removeEventListener("offline", offline);
      unsubscribe();
      unsubscribePhotos();
      window.removeEventListener(SENT_EVENT, photoSent);
      clearInterval(t);
    };
  }, [router]);

  if (online && pending === 0 && failed.length === 0 && photos === 0 && photosRefused.length === 0) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-[env(safe-area-inset-top)] z-30 mx-auto max-w-2xl bg-[var(--warn-soft)] p-2 text-center text-[var(--warn)] text-sm font-semibold text-amber-900"
    >
      {!online ? "No internet. " : ""}
      {pending > 0 ? `${pending} ${pending === 1 ? "entry" : "entries"} saved on this phone${who.length ? ` (${who.join(", ")})` : ""}, waiting to send.` : online || photos > 0 ? "" : "Back online."}
      {photos > 0 && <span className="block">{photos === 1 ? "One photo is" : `${photos} photos are`} waiting on this phone to send.</span>}
      {photosRefused.length > 0 && (
        <span className="block">
          {Array.from(new Set(photosRefused)).join(" ")}{" "}
          <button type="button" className="underline" onClick={() => dismissRefusedPhotos()}>
            Dismiss
          </button>
        </span>
      )}
      {failed.length > 0 && (
        <span className="block">
          {failed.length === 1 ? "One entry could not be sent" : `${failed.length} entries could not be sent`}: {Array.from(new Set(failed)).join("; ")}{" "}
          <button type="button" className="underline" onClick={() => dismissFailed(owner)}>
            Dismiss
          </button>
        </span>
      )}
    </div>
  );
}
