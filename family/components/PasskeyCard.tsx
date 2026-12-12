"use client";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { passkeyLine, passkeysSupported, passkeyWords } from "@/lib/passkey";

type Item = { id: string; friendly_name?: string; created_at: string };

/**
 * More → Sign-in: add a passkey on this phone, so the next sign-in is Face ID or a fingerprint,
 * and remove old ones (a lost phone). Shows nothing where it cannot work: a browser with no
 * passkeys, or passkeys off in Supabase.
 */
export function PasskeyCard() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [off, setOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabaseBrowser().auth.passkey.list();
    if (error) {
      if ((error as { code?: string }).code === "passkey_disabled") setOff(true);
      else setItems([]);
      return;
    }
    setItems(data ?? []);
  }, []);

  useEffect(() => {
    if (!passkeysSupported()) return setOff(true);
    void load();
  }, [load]);

  async function add() {
    setBusy(true);
    setMsg(null);
    const { error } = await supabaseBrowser().auth.registerPasskey();
    setBusy(false);
    if (error) {
      const words = passkeyWords(error as never);
      if (words) setMsg({ ok: false, text: words });
      return;
    }
    setMsg({ ok: true, text: "Added. Next time, sign in with the passkey." });
    void load();
  }

  async function remove(id: string) {
    setBusy(true);
    setMsg(null);
    const { error } = await supabaseBrowser().auth.passkey.delete({ passkeyId: id });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: passkeyWords(error as never) ?? "Could not remove it. Try again." });
    void load();
  }

  if (off || items === null) return null;

  return (
    <div className="card flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-semibold">Passkey</h2>
        <p className="muted">Sign in with Face ID or your fingerprint. No password to remember.</p>
      </div>
      {items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {items.map((p) => {
            const { name, added } = passkeyLine(p);
            return (
              <li key={p.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{name}</span>
                  {added && <span className="muted block text-sm">{added}</span>}
                </span>
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void remove(p.id)}>
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {msg && (
        <p role="status" className={`notice ${msg.ok ? "notice-ok" : "notice-danger"}`}>
          {msg.text}
        </p>
      )}
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void add()}>
        {busy ? "One moment…" : items.length ? "Add a passkey on this phone" : "Add a passkey"}
      </button>
    </div>
  );
}
