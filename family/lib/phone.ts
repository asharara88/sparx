/**
 * Phone numbers for "Sign in with a text" (Supabase phone sign-in, sent by Twilio). Supabase
 * wants the full international form (+971501234567); people type 050 123 4567. A number with
 * no country is read as the home country below: the family is in the UAE.
 * No imports here: the node test runner loads this file.
 */

/** The country a number without one is read in (UAE). */
export const HOME_COUNTRY_CODE = "971";

/**
 * The number in international form, or null when it cannot be one. Spaces, dashes, dots and
 * brackets are ignored; 00 means +; a leading 0 is the home country's trunk zero.
 */
export function toE164(input: string, country: string = HOME_COUNTRY_CODE): string | null {
  const raw = input.trim().replace(/[\s\-.()]/g, "");
  if (!raw) return null;
  let digits: string;
  if (raw.startsWith("+")) digits = raw.slice(1);
  else if (raw.startsWith("00")) digits = raw.slice(2);
  else if (raw.startsWith("0")) digits = country + raw.slice(1);
  else if (raw.startsWith(country) && raw.length > country.length + 7) digits = raw;
  else digits = country + raw;
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
}

/** For people to read: +971 50 123 4567 for a UAE mobile, else + and the digits. */
export function prettyPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const d = phone.replace(/\D/g, "");
  if (!d) return null;
  const uae = d.match(/^971(5\d)(\d{3})(\d{4})$/);
  return uae ? `+971 ${uae[1]} ${uae[2]} ${uae[3]}` : `+${d}`;
}

/** The words after "Signed in as": the account's e-mail, else its phone number. */
export function accountLabel(user: { email?: string | null; phone?: string | null } | null | undefined): string | null {
  if (!user) return null;
  return user.email || prettyPhone(user.phone) || null;
}

/** A code from the text: only its digits, 4 to 10 of them (Supabase's code length is set in its dashboard). */
export function smsCode(input: string): string | null {
  const d = input.replace(/\D/g, "");
  return d.length >= 4 && d.length <= 10 ? d : null;
}

/** Plain words for Supabase's answers to a text sign-in. */
export function smsWords(message: string): string {
  const m = message.toLowerCase();
  if (/unsupported phone provider|phone signups are disabled|provider is not enabled|sms provider/.test(m)) return "Text sign-in is not switched on yet. Use your e-mail for now.";
  if (/expired or is invalid|invalid otp|token has expired|otp_expired/.test(m)) return "That code is wrong or too old. Check it, or send a new one.";
  if (/rate limit|too many|security purposes/.test(m)) return "Too many texts just now. Wait a minute and try again.";
  if (/invalid phone|phone number|e\.164/.test(m)) return "That number did not work. Check it, with the country code for a number abroad.";
  if (/sending confirmation otp|error sending|twilio/.test(m)) return "The text could not be sent. Check the number, or use your e-mail.";
  if (/failed to fetch|network/.test(m)) return "No connection. Check the internet and try again.";
  return message;
}
