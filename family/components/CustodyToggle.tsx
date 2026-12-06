"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useMe } from "@/lib/me-context";
import { can } from "@/lib/types";
import { childName } from "@/lib/names";

/** "Who has the child" — one tap to open, one tap to choose. */
export function CustodyToggle({
  subjectId,
  custody,
  inline = false,
}: {
  subjectId: string;
  custody: { member_id: string; name: string | null } | null;
  /** Home's header: plain words after the age ("with Dana ▾"), not a chip; its menu opens
   *  across the screen under the header, so a narrow spot cannot push it off the edge. */
  inline?: boolean;
}) {
  const me = useMe();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<{ id: string; display_name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const allowed = can(me, "lana", "add");

  useEffect(() => {
    if (!open) return;
    supabaseBrowser()
      .from("members")
      .select("id, display_name")
      .eq("is_active", true)
      .order("display_name")
      .then(({ data }: { data: { id: string; display_name: string }[] | null }) => setMembers(data ?? []));
  }, [open]);

  async function choose(memberId: string) {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabaseBrowser().rpc("custody_set", { p_subject_id: subjectId, p_member_id: memberId });
    setBusy(false);
    const res = data as { ok: boolean; message?: string } | null;
    // On failure the menu stays open and says why, rather than closing as if it worked.
    if (error || !res?.ok) return setMsg(res?.message ?? error?.message ?? "Could not change that. Try again.");
    setOpen(false);
    router.refresh();
  }

  const name = childName(me);
  const label = custody?.name ? `With ${custody.member_id === me.member.id ? "me" : custody.name}` : `Who has ${name}?`;
  const shown = inline ? label.charAt(0).toLowerCase() + label.slice(1) : label;
  if (!allowed) return <span className={inline ? "min-w-0 truncate" : "chip"}>{shown}</span>;

  return (
    <div className={inline ? "relative block w-full min-w-0" : "relative"}>
      {/* Inline, the words give way first ("who has Lan… ▾") and the ▾ stays: beside Home's two
          round buttons the column is about 100 px at 320 px wide, and large text would spill. The
          button is as wide as the column, so the words are cut only when the column is too narrow
          for them (a button as wide as its own words cut them every time); 0.8em is the " ▾" (0.74em
          measured) with a little to spare. */}
      <button className={inline ? "-my-3 block w-full whitespace-nowrap py-3 text-left font-semibold" : "chip"} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {inline ? (
          <>
            <span className="inline-block max-w-[calc(100%-0.8em)] truncate align-bottom">{shown}</span> ▾
          </>
        ) : (
          <>{shown} ▾</>
        )}
      </button>
      {open && (
        <div className={`${inline ? "fixed inset-x-5 top-[calc(env(safe-area-inset-top)+5.5rem)] z-40" : "absolute right-0 z-10 mt-2 w-64"} rounded-2xl border border-[var(--line)] bg-[var(--card)] p-2 shadow-lg`}>
          <p className="muted px-2 py-1 text-sm">Who has {name} now?</p>
          {msg && (
            <p role="alert" className="notice notice-danger my-1 text-sm">
              {msg}
            </p>
          )}
          {members.length === 0 && <p className="px-2 py-2">Loading…</p>}
          {members.map((m) => (
            <button
              key={m.id}
              className="btn my-1 w-full justify-start"
              disabled={busy}
              aria-pressed={custody?.member_id === m.id}
              onClick={() => choose(m.id)}
            >
              {m.id === me.member.id ? `Me (${m.display_name})` : m.display_name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
