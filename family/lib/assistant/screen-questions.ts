import { can, type Me } from "../types.ts";
import { childName } from "../names.ts";

/**
 * Which screen the helper was opened from, as its prompt knows them (app/api/assistant). The
 * star (components/HelperFab) sends it to Ask as `?from=`; the server reads it back from there.
 */
export function screenOf(path: string): string | null {
  if (path === "/") return "home";
  if (path.startsWith("/baby/milk")) return "milk";
  if (path.startsWith("/baby")) return "child";
  if (path.startsWith("/calendar")) return "calendar";
  return null;
}

/**
 * A question or two about the screen the helper was opened from, first among Ask's one-tap rows.
 * Questions only, never a phrase that logs something ("Put 120 ml in the freezer" would save in
 * one tap).
 */
export function questionsFor(screen: string | null, me: Me): string[] {
  const child = childName(me);
  if (screen === "milk") return ["How long will the fridge last?", "What is in the freezer?"];
  if (screen === "child" && can(me, "lana", "view")) return [`When did ${child} last feed?`, `How did ${child} sleep last night?`];
  if (screen === "calendar" && can(me, "calendar", "view")) return ["What is on tomorrow?"];
  return [];
}
