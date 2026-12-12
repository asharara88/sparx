import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { HomeSummary, Me, RpcError } from "@/lib/types";
import { can } from "@/lib/types";
import { byKind, byMonth, findGroup, hearted, type GalleryBy, type GalleryPhoto } from "@/lib/gallery";
import { PageHeader } from "@/components/PageHeader";
import { GalleryRows, PhotoGrid } from "@/components/PhotoGallery";
import { meOnce } from "@/lib/server/me";
import { homeSummary } from "@/lib/server/child";

export const dynamic = "force-dynamic";

type View = GalleryBy | "hearts";

/**
 * The child's photos (photo moments, phase 2; migration 7240). One question: where is that photo?
 * By month of her life, by kind of entry (Firsts first), or a parent's hearts. A month or a kind
 * opens its photos; a photo opens large. The photo rules (7140) decide what is listed.
 */
export default async function PhotosPage({ searchParams }: { searchParams: Promise<{ by?: string | string[]; g?: string | string[] }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: meData } = await meOnce();
  const me = meData as Me;
  if (!can(me, "lana", "view") || !can(me, "photos", "view")) redirect("/baby?tab=about");
  const tz = me.household.timezone;
  const { data: sumData } = await homeSummary(supabase, me);
  const summary = sumData as HomeSummary | RpcError;
  if (!summary.ok) redirect("/baby");
  const s = summary.subject;
  const { data } = await supabase.rpc("photos_gallery", { p_subject_id: s.id });
  const res = data as { ok: boolean; photos?: GalleryPhoto[]; more?: boolean } | null;
  const photos = res?.ok ? (res.photos ?? []) : [];
  const birth = s.birth_date ?? null;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const by: View = one(sp.by) === "kind" ? "kind" : one(sp.by) === "hearts" ? "hearts" : "month";
  const key = one(sp.g);

  // A month or a kind, opened.
  if (key && by !== "hearts") {
    const group = findGroup(photos, by, key, birth, tz);
    if (!group) redirect(`/baby/photos?by=${by}`);
    return (
      <div className="flex flex-col gap-4">
        <PageHeader back={`/baby/photos?by=${by}`} title={group.title} subtitle={group.hint} />
        <PhotoGrid photos={group.items} birthDate={birth} tz={tz} />
      </div>
    );
  }

  const tab = (k: View, label: string) => (
    <Link prefetch={false} href={`/baby/photos?by=${k}`} aria-current={by === k ? "page" : undefined}>
      {label}
    </Link>
  );
  const hearts = by === "hearts" ? hearted(photos) : [];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/baby?tab=about" title="Photos" />
      {photos.length === 0 ? (
        <p className="muted px-1">No photos yet. Add one with the camera on any entry.</p>
      ) : (
        <>
          <nav className="segmented" aria-label="Sort the photos">
            {tab("month", "Months")}
            {tab("kind", "Kinds")}
            {tab("hearts", "Hearts")}
          </nav>
          {by === "hearts" ? (
            hearts.length ? (
              <PhotoGrid photos={hearts} birthDate={birth} tz={tz} heartsOnly />
            ) : (
              <p className="muted px-1">{me.role.id === "admin" ? "Tap the heart on a photo to keep it here." : "A parent's favourite photos show here."}</p>
            )
          ) : (
            <GalleryRows groups={by === "kind" ? byKind(photos) : byMonth(photos, birth, tz)} base={`/baby/photos?by=${by}`} />
          )}
          {res?.more && <p className="muted px-1 text-sm">The newest 2000 photos are shown.</p>}
        </>
      )}
    </div>
  );
}
