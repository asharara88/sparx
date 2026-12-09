"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useMe } from "@/lib/me-context";
import { CHILD_COOKIE, shownChild } from "@/lib/child-cookie";
import { possessive } from "@/lib/names";

/**
 * A tab that fell behind (DESIGN.md, "More than one child"). Moving between screens inside the
 * app does not redraw the layout, so after a switch in another tab this tab's tab bar and helper
 * button can still hold the child it was drawn for. When the tab comes back into view, and on
 * each change of screen, the child the cookie now names is compared with the one this tab was
 * drawn for; if they differ the page is loaded again, once. Never with no signal (the saved
 * copy would answer and could loop), never over an open sheet or a half-filled form (one line
 * offers it instead), at most once per mismatch (a mark in sessionStorage). Whatever it shows,
 * a tab saves to the child it names: the ids on the page are the ones the server drew.
 * Drawn by the layout only in a home with two or more children.
 */
export function ChildBind({ shown }: { shown: string }) {
  const me = useMe();
  const path = usePathname();
  const [behind, setBehind] = useState<string | null>(null);
  // Typed into since this screen opened. React keeps a controlled input's defaultValue equal to
  // its value, so comparing the two cannot tell a half-filled form: any input or change counts.
  const typed = useRef(false);

  useEffect(() => {
    typed.current = false;
    const mark = () => {
      typed.current = true;
    };
    document.addEventListener("input", mark, true);
    document.addEventListener("change", mark, true);
    return () => {
      document.removeEventListener("input", mark, true);
      document.removeEventListener("change", mark, true);
    };
  }, [path]);

  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== "visible") return;
      const jar = document.cookie.split("; ").find((c) => c.startsWith(`${CHILD_COOKIE}=`));
      const want = shownChild(me.subjects, jar ? decodeURIComponent(jar.slice(CHILD_COOKIE.length + 1)) : null);
      if (!want || want === shown) return setBehind(null);
      if (!navigator.onLine) return;
      const busy = typed.current || !!document.querySelector('[role="dialog"]');
      const mark = `elnunu.child-bind:${shown}:${want}`;
      let tried = false;
      try {
        tried = sessionStorage.getItem(mark) === "1";
        if (!busy && !tried) sessionStorage.setItem(mark, "1");
      } catch {
        tried = true; // no storage: never risk a loop, offer the line instead
      }
      if (busy || tried) return setBehind(want);
      location.reload();
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [me.subjects, shown, path]);

  if (!behind) return null;
  const name = (id: string) => me.subjects?.find((s) => s.id === id)?.name ?? "";
  return (
    <div role="status" className="fixed inset-x-0 top-[env(safe-area-inset-top)] z-30 mx-auto flex max-w-2xl items-center gap-2 bg-[var(--warn-soft)] px-5 py-1 text-sm font-semibold">
      <span className="flex-1">This screen is {possessive(name(shown))}.</span>
      <button type="button" className="min-h-[44px] underline" onClick={() => location.reload()}>
        Show {name(behind)}
      </button>
    </div>
  );
}
