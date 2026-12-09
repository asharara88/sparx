import { Icon } from "./Icon";

export interface SwitchRow {
  id: string;
  name: string;
  /** Home only: one state line from children_now() ("fed 3 h ago · asleep 40 min"). */
  line?: string | null;
}

/**
 * The child's name as the switch (DESIGN.md, "More than one child"): drawn only in a home with
 * two or more children, on the name at the top of Home, the child's page, the simple screen and
 * the two quick-log screens. A <details> on the name, opening one row per other child; each row
 * is a small form that posts to /api/child/switch, which sets the phone's child and loads
 * `next` again. Drawn on the server, no script, no link that changes the child. It adds no
 * block: the rows open over the page, under the name. `heading` is the name as the screen
 * draws it (its own <h1>); `big` is the simple screen's large rows.
 */
export function ChildSwitch({ heading, others, next, big = false, label = "Show another child" }: { heading: React.ReactNode; others: SwitchRow[]; next: string; big?: boolean; label?: string }) {
  return (
    <details className="child-switch min-w-0">
      <summary className="flex min-w-0 items-center gap-1" aria-label={label}>
        {heading}
        <Icon name="down" size={18} />
      </summary>
      <ul className={`child-switch-menu${big ? " child-switch-big" : ""}`}>
        {others.map((o) => (
          <li key={o.id} className="row p-0">
            <form method="post" action="/api/child/switch" className="w-full">
              <input type="hidden" name="child" value={o.id} />
              <input type="hidden" name="next" value={next} />
              <button type="submit" className="flex min-h-[44px] w-full flex-col items-start justify-center px-4 py-2 text-left">
                <span className="font-semibold">{o.name}</span>
                {o.line ? <span className="muted text-sm">{o.line}</span> : null}
              </button>
            </form>
          </li>
        ))}
      </ul>
    </details>
  );
}
