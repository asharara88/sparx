import { supabaseBrowser } from "@/lib/supabase/client";
import { passwordErrorWords, passwordSaveOk } from "@/lib/join";

/**
 * The password step (migration 7101), run from a tap on the join page or the start form; never
 * while a server page renders. It saves the password she chose, which replaces any password on
 * the account and signs every other session out (one a stranger opened with a password he chose
 * before she came); then signs in with it, so this session proves she knows the password, which
 * is what the database checks; then signs other sessions out once more (a password she already
 * had is "saved" without signing anyone out). Each step repeats safely: a second tap after a
 * dropped connection meets same_password, which counts as saved. Null when done, else the words.
 */
export async function choosePassword(email: string | null, password: string, phone: string | null = null): Promise<string | null> {
  // An account made by a text has a phone number and no e-mail; it signs in with that instead.
  const login = email ? { email, password } : phone ? { phone, password } : null;
  if (!login) return passwordErrorWords("no_email", "save");
  const auth = supabaseBrowser().auth;
  const saved = await auth.updateUser({ password }).catch(() => ({ error: { code: "network" } }));
  const code = saved.error ? (saved.error.code ?? "unknown") : null;
  if (!passwordSaveOk(code)) return passwordErrorWords(code, "save");
  const signedIn = await auth.signInWithPassword(login).catch(() => ({ error: { code: "network" } }));
  if (signedIn.error) return passwordErrorWords(signedIn.error.code ?? null, "sign_in");
  await signOutOthers();
  return null;
}

/**
 * Signs every other session of this account out, best effort. An account with no password counts
 * as proven only while no other session is signed in to it (a stranger can hold one: an anonymous
 * sign-in that took her address, a sign-in linked to it). When joining or starting a home answers
 * password_first and no boxes were shown, the page calls this and asks once more; only if the
 * answer is the same does it show the boxes. So a Google-only person on two phones still gets in
 * with one tap, and nobody else's other phones are signed out for nothing.
 */
export async function signOutOthers(): Promise<void> {
  await supabaseBrowser().auth.signOut({ scope: "others" }).catch(() => undefined);
}
