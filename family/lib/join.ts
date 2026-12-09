/**
 * Joining a home by invite link (migration 5300). The link is /join/<token>. Opening it
 * signed out shows the home and the name waiting, with sign-in on the same screen; the
 * token is kept in a short-lived cookie meanwhile, so an e-mail link (which lands on
 * /auth/callback with no query of its own: Supabase honours only redirect URLs that
 * match its allow-list exactly) comes back to the join screen. No imports here: the
 * node test runner loads this file.
 */
export const JOIN_COOKIE = "elnunu_join";
export const JOIN_COOKIE_MAX_AGE = 60 * 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The token when it is a uuid, else null: a cookie or path segment is never trusted blindly. */
export function inviteToken(v: string | null | undefined): string | null {
  return v && UUID.test(v) ? v.toLowerCase() : null;
}

export function joinPath(token: string): string {
  return `/join/${token}`;
}

/** The page an e-mail link lands on next: the join screen the device was on, else `next`. */
export function afterSignIn(next: string, joinCookie: string | null | undefined): string {
  const token = inviteToken(joinCookie);
  return token && next === "/" ? joinPath(token) : next;
}

/**
 * Where a password-reset link lands: the join screen the device was on, with ?reset=1 so its
 * password boxes show whatever the link's state (she asked for a new password, so she chooses it
 * there), else the password page. An account in no home never reaches the password page (the app
 * shows "Not in a home yet" first), so a reset started on the join page must come back to it.
 */
export function afterRecovery(joinCookie: string | null | undefined): string {
  const token = inviteToken(joinCookie);
  return token ? `${joinPath(token)}?reset=1` : "/me/password?reset=1";
}

/**
 * The password step (migration 7101): on the join page, and when someone in no home starts one.
 * Saving a password the account already has is refused by the auth server with the code
 * same_password; here that is the good case (she knows the password), so it counts as saved.
 */
export function passwordSaveOk(code: string | null | undefined): boolean {
  return !code || code === "same_password";
}

/** What a failed step says, in the app's words. `stage` is where it stopped. */
export function passwordErrorWords(code: string | null | undefined, stage: "save" | "sign_in"): string {
  if (stage === "sign_in") return "Your password is saved. Tap again to go on.";
  if (code === "weak_password") return "Choose a longer or less common password.";
  // A second sign-in step (MFA) on the account: the app has no screen for one, so someone else set
  // it up, and the auth server refuses a new password from this session (a reset link too).
  if (code === "insufficient_aal")
    return "This account has a second sign-in step that you did not set up, so its password cannot be changed here. Ask the admin who sent you the link or code.";
  if (code === "current_password_required") return "Sign out, then use Forgot password with this e-mail. The link brings you back here.";
  if (code === "reauthentication_needed" || code === "session_not_found" || code === "session_expired" || code === "refresh_token_not_found")
    return "Sign out, sign in again, then open this link again.";
  return "Could not save the password. Check the internet and try again.";
}

/** The two boxes, checked before anything is sent: null when they are fine. */
export function passwordBoxesWords(password: string, again: string): string | null {
  if (password.length < 8) return "Use at least 8 characters.";
  if (password !== again) return "The two passwords are not the same.";
  return null;
}
