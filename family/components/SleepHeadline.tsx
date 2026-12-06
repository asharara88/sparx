"use client";
import { useSyncExternalStore } from "react";
import { headlineWith, homeCardKind, subscribeHomeCardKind } from "@/lib/home-card";

/**
 * Sleep today's headline on Home, drawn only while the state card above says nothing of
 * sleep (lib/home-card.ts). The server decides first, from what it knows; on the phone the
 * headline then follows the card as HomeState has it, so a feed started or stopped with no
 * signal moves both at once.
 */
export function SleepHeadline({ serverKind, children }: { /** The state card's kind as the server drew it. */ serverKind: string; children: React.ReactNode }) {
  const kind = useSyncExternalStore(subscribeHomeCardKind, () => homeCardKind() ?? serverKind, () => serverKind);
  return headlineWith(kind) ? <>{children}</> : null;
}
