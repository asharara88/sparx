/**
 * Is reading a vaccine card on for this home? One switch on the server, VACCINE_CARD:
 *   unset or empty  the platform home only (Mido's: the first home on the deployment, `me.platform`);
 *   "all"           every home;
 *   "off"           no home.
 * Any other value reads as unset. A home where the helper is off (ASSISTANT_OTHER_HOMES=off, every
 * home but the platform one) has no reading either: a page read is a helper turn.
 *
 * Pure, no "@/" imports: the unit tests load it as it is.
 */
const OFF_WORDS = ["off", "0", "false", "no"];

export function cardReadingOn(env: Record<string, string | null | undefined>, platform: boolean): boolean {
  const v = (env.VACCINE_CARD ?? "").trim().toLowerCase();
  if (OFF_WORDS.includes(v)) return false;
  if (!platform && OFF_WORDS.includes((env.ASSISTANT_OTHER_HOMES ?? "").trim().toLowerCase())) return false;
  if (v === "all") return true;
  return platform;
}
