import Link from "next/link";
import { possessive } from "@/lib/names";
import { PLAN_DAYS } from "@/lib/food/plan";
import { Icon, type IconName } from "./Icon";

/**
 * The doors under Meals (DESIGN.md, "Feeding"): one white list of the screens behind it.
 * "{Name}'s foods" is what her log holds, for good; "This week's plan" is the seven days a
 * parent set, and its grey hint says how many of them hold a meal ("5 of 7 days"; nothing
 * where none does). They took the place of "The week" fold: the pager gives each day, and
 * what was eaten is on her foods.
 */
export function MealDoors({ name, planned }: { /** The child's name. */ name: string; /** How many of the plan's days, from today, hold a meal. */ planned: number }) {
  return (
    <Doors
      label="More on meals"
      doors={[
        { href: "/baby/meals/foods", icon: "bowl", label: `${possessive(name)} foods`, hint: null },
        { href: "/baby/meals/plan", icon: "calendar", label: "This week's plan", hint: planned > 0 ? `${planned} of ${PLAN_DAYS} days` : null },
      ]}
    />
  );
}

export type Door = { href: string; icon: IconName; label: string; hint: string | null };

/** One white list of doors: an icon, the screen's name, its one grey fact, and the way in. */
export function Doors({ label, doors }: { /** What the list is, for a screen reader. */ label: string; doors: Door[] }) {
  return (
    <nav aria-label={label} className="card flex flex-col p-0">
      {doors.map((d) => (
        <Link prefetch={false} key={d.href} href={d.href} className="row row-link px-4">
          <span className="flex w-8 shrink-0 justify-center text-[var(--accent)]">
            <Icon name={d.icon} size={20} />
          </span>
          {/* The hint sits on the right where the two fit on a line, and under the label where they do
              not (320 px, or large text): it is the row's one fact, so it is never cut to "4 …". A
              long name is cut, never pushed off the screen. */}
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
            <span className="min-w-0 truncate font-medium">{d.label}</span>
            {d.hint && <span className="muted whitespace-nowrap text-sm">{d.hint}</span>}
          </span>
          <Icon name="forward" size={18} className="muted shrink-0" />
        </Link>
      ))}
    </nav>
  );
}
