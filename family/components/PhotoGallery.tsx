"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { GalleryGroup, GalleryPhoto } from "@/lib/gallery";
import { photoWhat } from "@/lib/gallery";
import { ageWords } from "@/lib/norms";
import { fmtWhen, ymdInZone } from "@/lib/time";
import { photoUrls, savePhoto } from "@/lib/photos";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useMe } from "@/lib/me-context";
import { photoRules } from "@/lib/photo-rules";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";

/** Sign every path in one request (lib/photos `photoUrls`); a small picture where there is one. */
function useUrls(paths: string[]): Map<string, string> {
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const key = paths.join("|");
  useEffect(() => {
    let live = true;
    const list = key ? key.split("|") : [];
    if (list.length) void photoUrls(list).then((u) => { if (live) setUrls(u); }).catch(() => undefined);
    return () => { live = false; };
  }, [key]);
  return urls;
}

/**
 * The months or the kinds, as one white list (DESIGN.md: list rows): the newest photo's small
 * picture, the group's name and dates, how many photos on the right. A tap opens its photos.
 */
export function GalleryRows({ groups, base }: { groups: GalleryGroup[]; base: string }) {
  const covers = groups.map((g) => g.items[0].thumb ?? g.items[0].path);
  const urls = useUrls(covers);
  return (
    <ul className="card flex flex-col p-0">
      {groups.map((g, i) => (
        <li key={g.key}>
          <Link prefetch={false} href={`${base}&g=${encodeURIComponent(g.key)}`} className="row row-link px-4">
            <Thumb src={urls.get(covers[i])} className="h-12 w-12 rounded-xl" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{g.title}</span>
              {g.hint && <span className="muted block text-sm">{g.hint}</span>}
            </span>
            <span className="font-semibold tabular-nums">{g.items.length}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * A group's photos, three to a row of square small pictures (a photo is the one thing on this
 * screen that is read as a picture, not as words). A tap opens it at full size.
 */
export function PhotoGrid({ photos, birthDate, tz, heartsOnly = false }: { photos: GalleryPhoto[]; birthDate: string | null; tz: string; heartsOnly?: boolean }) {
  const [shown, setShown] = useState(photos);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => setShown(photos), [photos]);
  const thumbs = shown.map((p) => p.thumb ?? p.path);
  const urls = useUrls(thumbs);
  return (
    <>
      <ul className="grid grid-cols-3 gap-1">
        {shown.map((p, i) => (
          <li key={p.id}>
            <button type="button" className="relative block aspect-square w-full overflow-hidden rounded-lg" aria-label={`${photoWhat(p)}, ${fmtWhen(p.at, tz)}`} onClick={() => setOpen(i)}>
              <Thumb src={urls.get(thumbs[i])} className="h-full w-full" />
              {p.heart && (
                <span className="absolute bottom-1 right-1 text-white drop-shadow" aria-hidden>
                  <Icon name="heart" size={16} />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {open != null && shown[open] && (
        <PhotoViewer
          photos={shown}
          index={open}
          birthDate={birthDate}
          tz={tz}
          onMove={setOpen}
          onHeart={(id, on) => setShown((all) => all.map((p) => (p.id === id ? { ...p, heart: on || undefined } : p)))}
          onClose={() => {
            setOpen(null);
            // In Hearts, a photo whose heart came off leaves the grid once the viewer closes
            // (not while it is open: newer and older would jump).
            if (heartsOnly) setShown((all) => all.filter((p) => p.heart));
          }}
        />
      )}
    </>
  );
}

/** One photo, large, with what it was, when and how old, who added it; a parent's heart; Save. */
function PhotoViewer({ photos, index, birthDate, tz, onMove, onHeart, onClose }: {
  photos: GalleryPhoto[]; index: number; birthDate: string | null; tz: string;
  onMove: (i: number) => void; onHeart: (id: string, on: boolean) => void; onClose: () => void;
}) {
  const me = useMe();
  const p = photos[index];
  const urls = useUrls([p.path]);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => setMsg(null), [p.id]);
  const parent = me.role.id === "admin" && !me.preview;
  const maySave = photoRules(me.member).save;
  const day = ymdInZone(new Date(p.at), tz);
  const age = birthDate && day >= birthDate.slice(0, 10) ? ageWords(birthDate, day) : null;
  async function heart() {
    const on = !p.heart;
    setMsg(null);
    onHeart(p.id, on); // the tap answers at once (DESIGN.md rule 9); a refusal puts it back
    const { data, error } = await supabaseBrowser().rpc("photo_heart_set", { p_id: p.id, p_on: on });
    const res = data as { ok: boolean; message?: string } | null;
    if (error || !res?.ok) {
      onHeart(p.id, !on);
      setMsg(res?.message ?? "Could not save the heart.");
    }
  }
  async function keep() {
    setMsg(null);
    if (!(await savePhoto(p.path, `elnunu-${day}.jpg`, urls.get(p.path)))) setMsg("Could not save the photo.");
  }
  return (
    <Sheet title={photoWhat(p)} onClose={onClose}>
      <span className="relative block w-full overflow-hidden rounded-[var(--radius)] bg-[var(--card-2)]">
        {urls.get(p.path) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={urls.get(p.path)} alt={photoWhat(p)} className="block h-auto max-h-[62vh] w-full object-contain" />
        ) : (
          <span className="block aspect-[4/3]" aria-hidden />
        )}
      </span>
      <p className="muted text-sm">{[fmtWhen(p.at, tz), age, p.by_name].filter(Boolean).join(" · ")}</p>
      <div className="flex items-center gap-1">
        <button type="button" className="min-h-[44px] min-w-[44px] px-2" aria-label="Newer photo" disabled={index === 0} onClick={() => onMove(index - 1)}>
          <Icon name="back" size={20} />
        </button>
        <button type="button" className="min-h-[44px] min-w-[44px] px-2" aria-label="Older photo" disabled={index === photos.length - 1} onClick={() => onMove(index + 1)}>
          <Icon name="forward" size={20} />
        </button>
        <span className="flex-1" />
        {parent && (
          <button type="button" className={`min-h-[44px] min-w-[44px] px-2 ${p.heart ? "text-[var(--accent)]" : "muted"}`} aria-label={p.heart ? "Take the heart off" : "Heart this photo"} aria-pressed={!!p.heart} onClick={() => void heart()}>
            <Icon name="heart" size={22} />
          </button>
        )}
        {maySave && (
          <button type="button" className="muted min-h-[44px] px-2 font-semibold" disabled={!urls.get(p.path)} onClick={() => void keep()}>
            Save
          </button>
        )}
        {p.entry && (
          <Link prefetch={false} href={`/baby/entry/${p.entry}`} className="muted flex min-h-[44px] items-center px-2 font-semibold">
            Entry
          </Link>
        )}
      </div>
      {msg && <p className="text-sm text-[var(--danger)]" role="alert">{msg}</p>}
    </Sheet>
  );
}

/** A small picture, or a quiet space while it loads (no broken-image mark). */
function Thumb({ src, className }: { src: string | undefined; className: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" decoding="async" className={`shrink-0 bg-[var(--card-2)] object-cover ${className}`} />
  ) : (
    <span className={`block shrink-0 bg-[var(--card-2)] ${className}`} aria-hidden />
  );
}
