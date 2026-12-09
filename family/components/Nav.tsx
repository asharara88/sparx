"use client";
import type React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMe } from "@/lib/me-context";
import { can } from "@/lib/types";
import { child, childName } from "@/lib/names";
import { Icon, type IconName } from "@/components/Icon";
import { usePageSwap } from "@/components/PageSwap";
import { markLogFrom, openLogHere } from "@/lib/log-bus";
import { useEffect } from "react";
import { notePath } from "@/lib/nav-history";
import { feedingTab } from "@/lib/day";

/**
 * Home, the child, ＋, Feeding, More (DESIGN.md, "The bottom bar"): the ＋ in the middle opens
 * the log sheet from any screen, as in Huckleberry; Chat, Calendar and the admin screens
 * live under More. Someone without the child's log gets Today, Calendar, Chat. Feeding is the
 * milk and the meals (30 November; it was "Milk"): it opens on Milk, or on Meals in a home
 * whose day says no milk is stored (lib/day.ts feedingTab).
 */
export function Nav() {
  const me = useMe();
  const path = usePathname();
  const swap = usePageSwap();
  // Every screen as it changes, so a Back arrow knows whether there is a screen to go back to.
  useEffect(() => notePath(path), [path]);
  // The skeleton shows the moment a tab is tapped (rule 9): a plain tap only, not a
  // click that opens the tab elsewhere (a modifier key, a middle button) and leaves this page.
  const plain = (e: React.MouseEvent) => !(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
  const go = (e: React.MouseEvent, href: string) => {
    if (plain(e)) swap(href);
  };
  // ＋ opens the log sheet where the person is when the screen has one (Home, the child's page);
  // from anywhere else it goes to the child's page, and closing the sheet comes back here.
  const log = (e: React.MouseEvent, href: string) => {
    if (!plain(e)) return;
    if (openLogHere()) {
      e.preventDefault();
      return;
    }
    markLogFrom(path);
    swap(href);
  };
  const staff = !can(me, "lana", "view");
  // The child's day as me() carries it: absent (an older session, no day saved) opens on Milk.
  const feeding = feedingTab(child(me)?.day);
  const hasFeeding = !staff && !me.member.simple_mode;
  const onFeeding = path.startsWith("/baby/milk") || path.startsWith("/baby/meals");
  const items: { href: string; label: string; icon: IconName; log?: boolean }[] = [];
  if (staff) {
    items.push({ href: "/send", label: "Today", icon: "home" });
    if (can(me, "calendar", "view")) items.push({ href: "/calendar", label: "Calendar", icon: "calendar" });
    if (can(me, "chat", "view")) items.push({ href: "/chat", label: "Chat", icon: "chat" });
  } else {
    items.push({ href: "/", label: "Home", icon: "home" });
    if (can(me, "lana", "view")) items.push({ href: "/baby", label: childName(me), icon: "baby" });
    if (can(me, "lana", "add")) items.push({ href: "/baby?log=1", label: "Log", icon: "plus", log: true });
    if (hasFeeding) items.push({ href: feeding.href, label: "Feeding", icon: feeding.icon });
  }
  items.push({ href: "/me", label: "More", icon: "grid" });

  return (
    <nav aria-label="Main" className="tabbar">
      <ul style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
        {items.map((it) => {
          // More stays lit on the screens it opens (Chat, Calendar, Notes, Members, the helper's pages).
          const underMore = !staff && ["/chat", "/calendar", "/notes", "/members", "/audit", "/ask"].some((p) => path.startsWith(p));
          // Milk and Meals light Feeding, whichever of the two the tab opens on; without the tab (the simple screen) they are the child's.
          const active = it.log ? false : it.href === "/" ? path === "/" : it.href === "/baby" ? (path.startsWith("/baby") && !(hasFeeding && onFeeding)) || path.startsWith("/entry") : it.href === "/me" ? path.startsWith("/me") || underMore : it.href === feeding.href && hasFeeding ? onFeeding : path.startsWith(it.href);
          if (it.log)
            return (
              <li key={it.href}>
                <Link prefetch={false} href={it.href} onClick={(e) => log(e, it.href)} className="tab tab-log" aria-label="Log something">
                  <span className="tab-log-disc">
                    <Icon name="plus" size={28} strokeWidth={2.4} />
                  </span>
                </Link>
              </li>
            );
          return (
            <li key={it.href}>
              <Link prefetch={false} href={it.href} onClick={(e) => go(e, it.href)} aria-current={active ? "page" : undefined} className="tab">
                {it.icon === "home" ? (
                  // The first tab is the bear (Mido, 9 December): the house icon left for it, so the logo is on every
                  // screen and no screen grew. Drawn by CSS from public/brand/mark-mono.svg (.tab-bear), so it adds no JavaScript.
                  <span aria-hidden="true" className="tab-bear" />
                ) : (
                  <Icon name={it.icon} size={24} strokeWidth={active ? 2.25 : 1.75} />
                )}
                <span>{it.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
