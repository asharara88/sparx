"use client";

/**
 * The two boxes of the password step (the join page, and the start form for someone in no
 * home): choose one, type it again. The form that holds them checks and saves (lib/password-step.ts).
 */
export function PasswordBoxes({
  password,
  again,
  onPassword,
  onAgain,
  google = false,
}: {
  password: string;
  again: string;
  onPassword: (v: string) => void;
  onAgain: (v: string) => void;
  google?: boolean;
}) {
  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Choose a password</span>
        <input className="input" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => onPassword(e.target.value)} aria-describedby="pw-hint" />
        <span id="pw-hint" className="muted text-sm">
          At least 8 characters.
        </span>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">The same password again</span>
        <input className="input" type="password" autoComplete="new-password" minLength={8} value={again} onChange={(e) => onAgain(e.target.value)} />
      </label>
      {google && <p className="muted text-sm">You can still sign in with Google.</p>}
    </>
  );
}
