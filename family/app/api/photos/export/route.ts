import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { EXPORT_PART, exportName, exportParts, type ExportPhoto } from "@/lib/photo-export";
import { ZipWriter } from "@/lib/zip";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET ?home=<id>&part=1 → a zip of the home's photos on the log, for a parent. The database decides
 * who may ask (photos_all: an admin of the home) and which photos are the home's; each file
 * is then read as the signed-in parent, under the same storage rules as on screen, never
 * with the server's own key. Sent as it is built. EXPORT_PART photos to a zip; the Photos
 * screen offers one link per part. A file that cannot be read is named in a note inside the
 * zip, so a short download is never mistaken for a whole one.
 */
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "not_signed_in" }, { status: 401 });
  const [{ data, error }, { data: meData }] = await Promise.all([supabase.rpc("photos_all"), supabase.rpc("me")]);
  if (error) return NextResponse.json({ ok: false, error: "failed", message: error.message }, { status: 500 });
  const res = data as { ok: boolean; error?: string; message?: string; photos?: ExportPhoto[] } | null;
  if (!res?.ok) return NextResponse.json(res ?? { ok: false, error: "failed" }, { status: 403 });
  const all = res.photos ?? [];
  const parts = exportParts(all.length);
  const part = Math.min(parts, Math.max(1, Number.parseInt(new URL(req.url).searchParams.get("part") ?? "1", 10) || 1));
  const photos = all.slice((part - 1) * EXPORT_PART, part * EXPORT_PART);
  const home = (meData as { household?: { id?: string; name?: string; timezone?: string } } | null)?.household;
  // The link names the home its page showed. A plain link carries only the device's cookie, and
  // another tab may have moved that to another home: then nothing is sent, rather than the wrong home's photos.
  const asked = new URL(req.url).searchParams.get("home");
  if (!asked || asked !== home?.id)
    return NextResponse.json({ ok: false, error: "other_home", message: "This device is now showing another home. Go back, reload the Photos page and try again." }, { status: 409 });
  const tz = home?.timezone || "UTC";

  const zip = new ZipWriter();
  const missed: string[] = [];
  let i = 0;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        // Until something is sent: a pull that sends nothing is not asked again, and the download would hang.
        while (i < photos.length) {
          const p = photos[i++];
          const name = exportName(p, tz);
          // One photo that cannot be read never ends the download: it is named in the note instead.
          try {
            const { data: file, error: e } = await supabase.storage.from("photos").download(p.path);
            if (!e && file) {
              controller.enqueue(zip.add(name, new Uint8Array(await file.arrayBuffer()), new Date(p.occurred_at)));
              return;
            }
            missed.push(`${name}: ${e?.message ?? "not found"}`);
          } catch (e) {
            missed.push(`${name}: ${e instanceof Error ? e.message : "could not be read"}`);
          }
        }
        const note = [
          `Photos from the log of ${home?.name ?? "your home"} in elnunu.`,
          `Part ${part} of ${parts}: ${zip.count} of ${photos.length} photos in this file, ${all.length} in all.`,
          "Each file is named after the entry it is on: day, time, what it was, the child.",
          ...(missed.length ? ["", `These ${missed.length} could not be read and are NOT in this file:`, ...missed] : []),
          "",
        ].join("\r\n");
        controller.enqueue(zip.add(missed.length ? "READ ME - some photos are missing.txt" : "read me.txt", new TextEncoder().encode(note)));
        controller.enqueue(zip.end());
        controller.close();
      } catch (e) {
        controller.error(e);
      }
    },
  });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(stream, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="elnunu-photos-${day}${parts > 1 ? `-part-${part}-of-${parts}` : ""}.zip"`,
      "cache-control": "private, no-store",
    },
  });
}
