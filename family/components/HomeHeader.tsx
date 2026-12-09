import Link from "next/link";
import type { HomeSummary } from "@/lib/types";
import { Avatar } from "./Avatar";
import { CustodyToggle } from "./CustodyToggle";
import { Icon } from "./Icon";
import { ChildSwitch, type SwitchRow } from "./ChildSwitch";

/**
 * The top of Home: the child's photo, name and who has her on the left (her age is on her own
 * screen; it left Home on 24 November to bring the first screen back to 15 numbers); on the
 * right the round Calendar button (`calendar`: only for someone who may see the calendar), then
 * the round Emergency button, both high, out of the thumb's easy reach, on purpose: rare taps,
 * never tapped by accident (DESIGN.md, "Home"). Emergency stays last and red. The Calendar's
 * button has a spoken name and no words, so Home's counts are unchanged (Mido, 5 December).
 * The mic moved down into the "Tell me" bar at the thumb (9 November).
 */
export function HomeHeader({ summary, calendar = false, others = null }: { summary: HomeSummary; calendar?: boolean; /** Two or more children only: the others, for the switch on the name. */ others?: SwitchRow[] | null }) {
  const s = summary.subject;
  const photo = (s.profile?.photo_path as string | undefined) ?? null;
  return (
    <header className="flex items-center gap-3 pt-2">
      <Avatar name={s.name} path={photo} size={48} />
      <div className="min-w-0 flex-1">
        {others?.length ? (
          <ChildSwitch next="/" others={others} heading={<h1 className="truncate font-[family-name:var(--font-display)] text-2xl font-semibold leading-tight">{s.name}</h1>} />
        ) : (
          <h1 className="truncate font-[family-name:var(--font-display)] text-2xl font-semibold leading-tight">{s.name}</h1>
        )}
        {/* A div, not a <p>: the custody switch holds a menu, and nothing here clips it. */}
        <div className="muted flex min-w-0 items-center gap-1 text-[0.95rem]">
          <CustodyToggle inline subjectId={s.id} custody={summary.custody} />
        </div>
      </div>
      {calendar && (
        <Link prefetch={false} href="/calendar" className="round-btn tint-cal" aria-label="Calendar">
          <Icon name="calendar" size={21} />
        </Link>
      )}
      <Link prefetch={false} href="/baby/emergency" className="round-btn tint-danger" aria-label="Emergency">
        <Icon name="phone" size={21} />
      </Link>
    </header>
  );
}
