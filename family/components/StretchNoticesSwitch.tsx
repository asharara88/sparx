"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

/**
 * What to Expect, a parent's own off switch (migration 7200): the heads-up before a tough
 * stretch, and the stretch notices on her Home. Week by week and the monthly story stay.
 */
export function StretchNoticesSwitch({ on }: { on: boolean }) {
  const router = useRouter();
  const [checked, setChecked] = useState(on);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="card flex flex-col gap-2">
      <label className="flex min-h-[44px] items-center justify-between gap-3">
        <span>
          <span className="block font-semibold">Tough stretches</span>
          <span className="muted text-sm">A heads-up a few days before one, and a line on Home when one starts or ends. Week by week stays either way.</span>
        </span>
        <input
          type="checkbox"
          checked={checked}
          disabled={busy}
          onChange={async (e) => {
            const want = e.target.checked;
            setBusy(true);
            setMsg(null);
            const { data, error } = await supabaseBrowser().rpc("me_stretch_notices_set", { p_on: want });
            setBusy(false);
            const res = data as { ok: boolean; message?: string } | null;
            if (error || !res?.ok) return setMsg(res?.message ?? error?.message ?? "Could not save.");
            setChecked(want);
            router.refresh();
          }}
        />
      </label>
      {msg && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {msg}
        </p>
      )}
    </div>
  );
}
