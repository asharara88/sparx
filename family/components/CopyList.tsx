"use client";
import { useState } from "react";

/**
 * One plain button that copies a list, a line a thing, to paste into a message. Where the
 * phone refuses the clipboard the list is shown in a box to select by hand.
 */
export function CopyList({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "refused">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("refused");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="btn w-full" onClick={copy}>
        {state === "copied" ? "Copied" : "Copy the list"}
      </button>
      {state === "copied" && (
        <p role="status" className="sr-only">
          The list is copied.
        </p>
      )}
      {state === "refused" && <textarea className="input" readOnly rows={Math.min(8, text.split("\n").length)} value={text} aria-label="The list, to copy by hand" onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}
