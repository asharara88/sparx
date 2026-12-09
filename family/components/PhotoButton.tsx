"use client";
import { useEffect, useRef, useState } from "react";
import { readText } from "@/lib/ocr";
import { photoOwnTime } from "@/lib/photo-queue";
import { fmtWhen } from "@/lib/time";
import { Icon } from "./Icon";
import { PhotoGate } from "./PhotoConsent";

/**
 * The photo on a log entry: one small camera icon, never a step (DESIGN.md: a sheet does not
 * grow). Tap it and the camera opens; "Library" beside it picks a photo already on the phone.
 * Once a photo is chosen the icon becomes its small picture, with Remove. A photo from the
 * library offers its own date and time as the entry's time, and nothing changes until the
 * member taps Use. The photo itself goes up after the entry is saved (lib/photo-queue.ts).
 */
export function PhotoButton({
  file,
  onFile,
  onOwnTime,
  timezone,
  disabled,
  withText = false,
  onText,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
  /** The member took the library photo's own time for the entry (ISO). */
  onOwnTime?: (iso: string) => void;
  timezone: string;
  disabled?: boolean;
  /** Also offer to read the text off the photo, on the phone (a label, a receipt). */
  withText?: boolean;
  onText?: (text: string) => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [own, setOwn] = useState<string | null>(null);
  const [reading, setReading] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // The parent cleared the photo (the entry was saved): the preview and the offer go with it.
  useEffect(() => {
    if (file) return;
    setPreview((p) => {
      if (p) URL.revokeObjectURL(p);
      return null;
    });
    setOwn(null);
  }, [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function pick(f: File | null, fromLibrary: boolean) {
    setErr(null);
    setOwn(null);
    onFile(f);
    setPreview(f ? URL.createObjectURL(f) : null);
    if (camera.current) camera.current.value = "";
    if (library.current) library.current.value = "";
    if (f && fromLibrary && onOwnTime) setOwn(await photoOwnTime(f));
  }
  async function read() {
    if (!file) return;
    setErr(null);
    setReading(0);
    try {
      const text = await readText(file, (p) => setReading(p));
      onText?.(text);
      if (!text) setErr("No text found on the photo. Try closer, with more light.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not read the photo.");
    } finally {
      setReading(null);
    }
  }

  return (
    <PhotoGate label="Add a photo" disabled={disabled}>
      <div className="flex flex-col gap-2" role="group" aria-label="Photo">
        <div className="flex min-h-[44px] items-center gap-2">
          {preview ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="The photo you chose" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
              <span className="muted flex-1 text-sm">Photo added. It goes with the entry.</span>
              {withText && (
                <button type="button" className="px-2 text-sm font-semibold underline" onClick={() => void read()} disabled={disabled || reading !== null}>
                  {reading === null ? "Read the label" : `Reading… ${Math.round(reading * 100)}%`}
                </button>
              )}
              <button type="button" className="min-h-[44px] px-2 text-sm font-semibold underline" onClick={() => void pick(null, false)} disabled={disabled}>
                Remove
              </button>
            </>
          ) : (
            <>
              <label className={`icon-btn m-0 border border-[var(--line)] ${disabled ? "opacity-50" : ""}`} aria-label="Take a photo">
                <Icon name="camera" size={20} />
                <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" disabled={disabled} onChange={(e) => void pick(e.target.files?.[0] ?? null, false)} />
              </label>
              <label className={`flex min-h-[44px] items-center px-2 text-sm font-semibold underline ${disabled ? "opacity-50" : ""}`}>
                Library
                <input ref={library} type="file" accept="image/*" className="sr-only" disabled={disabled} onChange={(e) => void pick(e.target.files?.[0] ?? null, true)} />
              </label>
            </>
          )}
        </div>
        {own && onOwnTime && (
          <p className="flex items-center gap-2 text-sm">
            <span className="flex-1">The photo is from {fmtWhen(own, timezone)}. Use that time?</span>
            <button type="button" className="chip" onClick={() => { onOwnTime(own); setOwn(null); }} disabled={disabled}>
              Use
            </button>
            <button type="button" className="min-h-[44px] px-2 font-semibold underline" onClick={() => setOwn(null)}>
              No
            </button>
          </p>
        )}
        {err && <p className="text-sm text-[var(--warn)]">{err}</p>}
      </div>
    </PhotoGate>
  );
}
