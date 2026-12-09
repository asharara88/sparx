"use client";
import { useEffect, useState } from "react";
import { useMe } from "@/lib/me-context";
import { supabaseBrowser } from "@/lib/supabase/client";
import { CONSENT_ACCEPT, CONSENT_SECTIONS, CONSENT_TITLE, CONSENT_VERSION, consentCurrent } from "@/lib/photo-consent";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";

/** The consent wording, for the sheet and for the Photos screen. */
export function ConsentWords() {
  return (
    <div className="flex flex-col gap-3">
      {CONSENT_SECTIONS.map((s) => (
        <section key={s.heading}>
          <h3 className="font-semibold">{s.heading}</h3>
          <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-sm">
            {s.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The sheet a parent reads and accepts. `onDone` runs once the answer is stored. */
export function ConsentSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function accept() {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabaseBrowser().rpc("photo_consent_accept", { p_version: CONSENT_VERSION });
    setBusy(false);
    const res = data as { ok: boolean; message?: string } | null;
    if (error || !res?.ok) return setMsg(res?.message ?? error?.message ?? "Could not save your answer.");
    agreedAt = Date.now();
    onDone();
  }
  return (
    <Sheet title={CONSENT_TITLE} onClose={onClose}>
      <ConsentWords />
      {msg && <p className="text-sm text-[var(--danger)]">{msg}</p>}
      <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={() => void accept()}>
        {busy ? "Saving…" : CONSENT_ACCEPT}
      </button>
      <button type="button" className="min-h-[44px] font-semibold" onClick={onClose}>
        Not now
      </button>
    </Sheet>
  );
}

/**
 * When the home's answer was last seen to be yes. It is trusted for a few minutes, so adding
 * several photos asks the database once; after that, or after a withdrawal in this tab, the
 * next photo asks again (a parent may have withdrawn on another phone).
 */
let agreedAt = 0;
const TRUST_MS = 5 * 60_000;
const agreedNow = () => Date.now() - agreedAt < TRUST_MS;

/** The home withdrew, or its photos page changed the answer: the next photo asks the database again. */
export function forgetConsent() {
  agreedAt = 0;
}

/**
 * Stands where a log photo is added. While the PHOTO_CONSENT switch is off it is not there
 * at all: its children show, as before. While it is on, the home's answer is asked for at
 * the first tap (never on page load: no database call is added to any screen): agreed, and
 * the children show; not yet, and a parent reads the consent sheet, while anyone else is
 * told a parent decides first. Existing photos are untouched either way.
 */
export function PhotoGate({ children, label = "Add a photo", disabled }: { children: React.ReactNode; label?: string; disabled?: boolean }) {
  const me = useMe();
  const [state, setState] = useState<"unknown" | "asking" | "ok" | "sheet" | "wait">(agreedNow() || !me.photo_consent_on ? "ok" : "unknown");
  const [msg, setMsg] = useState<string | null>(null);
  const on = !!me.photo_consent_on;
  // An open gate closes when the yes it rests on is five minutes old, however long the screen
  // stays up: the next photo asks the database again.
  useEffect(() => {
    if (!on || state !== "ok") return;
    const t = setTimeout(() => setState("unknown"), Math.max(0, agreedAt + TRUST_MS - Date.now()));
    return () => clearTimeout(t);
  }, [on, state]);
  if (state === "ok") return <>{children}</>;
  async function tap() {
    setState("asking");
    setMsg(null);
    const { data, error } = await supabaseBrowser().rpc("photo_consent");
    const res = data as { ok?: boolean; consent?: { version?: number } | null } | null;
    if (error || !res?.ok) {
      setState("unknown");
      return setMsg("Could not check. Try again when you are online.");
    }
    if (consentCurrent(res.consent)) {
      agreedAt = Date.now();
      return setState("ok");
    }
    setState(me.role.id === "admin" && !me.preview ? "sheet" : "wait");
  }
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="btn" disabled={disabled || state === "asking"} onClick={() => void tap()}>
        <Icon name="camera" size={20} /> {label}
      </button>
      {state === "wait" && <p className="muted text-sm">A parent agrees to photos for the home first: Members, then Photos. Until then no photo can be added here.</p>}
      {msg && <p className="text-sm text-[var(--warn)]">{msg}</p>}
      {state === "sheet" && <ConsentSheet onClose={() => setState("unknown")} onDone={() => setState("ok")} />}
    </div>
  );
}
