import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Me, RpcError, SubjectName } from "@/lib/types";
import { can } from "@/lib/types";
import { PageHeader } from "@/components/PageHeader";
import { VaccineCard, type CardReadRow } from "@/components/VaccineCard";
import { meOnce } from "@/lib/server/me";
import { modelConfigured } from "@/lib/server/anthropic";
import { todayYmd } from "@/lib/time";
import { cardReadingOn } from "@/lib/vaccines/card-switch";
import { CARD_WORDS } from "@/lib/vaccines/card-flow";
import type { BookLine } from "@/lib/vaccines/card-match";

export const dynamic = "force-dynamic";

/**
 * A page of a child's vaccine card, read into the book (docs/DESIGN.md, "The vaccine card").
 * Only where VACCINE_CARD is on for this home; otherwise the book, as it always was. The child is
 * chosen here and carried in the link (`?child=`), or comes from the reading (`?read=`): a reading
 * is checked against its own child, never another.
 */
export default async function VaccineCardPage({ searchParams }: { searchParams: Promise<{ child?: string; read?: string }> }) {
  const { data: meData } = await meOnce();
  const me = meData as Me;
  if (!cardReadingOn(process.env, !!me.platform)) redirect("/baby/vaccines");
  const sp = await searchParams;
  const kids: SubjectName[] = (me.subjects ?? []).filter((s) => s.kind === "child");
  const today = todayYmd(me.household.timezone);

  const notAllowed = (title: string) => (
    <div className="flex flex-col gap-4">
      <PageHeader back="/baby/vaccines" title={title} />
      <section className="card flex flex-col gap-3">
        <p>{CARD_WORDS.notAllowed}</p>
        <Link href="/baby/vaccines" className="btn self-start">
          Back to the book
        </Link>
      </section>
    </div>
  );

  // A reading to check (the book's "Finish checking the card", or a reload).
  const readId = sp.read && /^[0-9a-f-]{36}$/i.test(sp.read) ? sp.read : null;
  if (readId) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("vaccine_card_read_get", { p_id: readId });
    const got = data as { ok: true; read: CardReadRow & { subject_id: string }; child: { id: string; name: string; birth_date: string | null }; book: BookLine[] } | RpcError | null;
    if (got && !got.ok && got.error === "not_allowed") return notAllowed("Vaccine card");
    if (!got || !got.ok) redirect("/baby/vaccines");
    const title = `${got.child.name}'s vaccine card`;
    // A reading still running, or one that failed, is read again from a new photo.
    const open = got.read.status === "open" || got.read.status === "closed";
    return (
      <div className="flex flex-col gap-4">
        <PageHeader back="/baby/vaccines" title={title} />
        <VaccineCard child={got.child} today={today} initial={open ? { read: got.read, book: got.book } : null} />
      </div>
    );
  }

  const chosen = sp.child ? kids.find((k) => k.id === sp.child) ?? null : kids.length === 1 ? kids[0] : null;
  if (!chosen) {
    if (sp.child || kids.length === 0) redirect("/baby/vaccines");
    // More than one child and none in the link: ask, with nothing chosen.
    return (
      <div className="flex flex-col gap-4">
        <PageHeader back="/baby/vaccines" title="Vaccine card" />
        <section className="card flex flex-col gap-3">
          <h2 className="section-title">Whose card is this?</h2>
          {kids.map((k) => (
            <Link key={k.id} href={`/baby/vaccines/card?child=${k.id}`} className="btn btn-lg w-full">
              {k.name}
            </Link>
          ))}
        </section>
      </div>
    );
  }
  if (me.preview || !can(me, chosen.module_id, "edit")) return notAllowed(`${chosen.name}'s vaccine card`);
  if (!modelConfigured()) redirect("/baby/vaccines");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/baby/vaccines" title={`${chosen.name}'s vaccine card`} />
      <VaccineCard child={{ id: chosen.id, name: chosen.name, birth_date: chosen.birth_date }} today={today} initial={null} />
    </div>
  );
}
