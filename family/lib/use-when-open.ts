import { useEffect, useRef, type RefObject } from "react";

/**
 * Runs `load` once, when what `ref` points at is first on show: at once when it is not inside a
 * closed <details> (a Fold), otherwise the first time that fold is opened. A new `key` (the
 * brief's kind turning from morning to evening on a refreshed page) runs it again the same way.
 *
 * Why: the helper's two cards sit in a closed row on the child's Week tab ("The helper"), and
 * each one, loaded, may write the day's brief or the week's note: a model call and some thirty
 * database calls, on the first open of the day, whether or not anyone opens the row. Loading
 * on open spends that only for a person who looks (9 December 2026; the speed check saw it as
 * Week at 36 to 40 database calls on a fresh database whenever the server had a model key).
 */
export function useWhenOpen(ref: RefObject<HTMLElement | null>, load: () => void, enabled = true, key?: string | null) {
  const latest = useRef(load);
  useEffect(() => {
    latest.current = load;
  });
  useEffect(() => {
    if (!enabled) return;
    const fold = ref.current?.closest("details");
    if (!fold || fold.open) {
      latest.current();
      return;
    }
    const onToggle = () => {
      if (!fold.open) return;
      fold.removeEventListener("toggle", onToggle);
      latest.current();
    };
    fold.addEventListener("toggle", onToggle);
    return () => fold.removeEventListener("toggle", onToggle);
  }, [ref, enabled, key]);
}
