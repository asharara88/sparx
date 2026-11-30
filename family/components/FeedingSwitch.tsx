import Link from "next/link";

/**
 * Milk | Meals, under the title of either half of the Feeding tab (DESIGN.md, "Feeding";
 * Mido, 30 November: the Milk tab became Feeding, with the meals beside the milk). One tap
 * across to the other half. Drawn only where both halves have a place: Milk where milk is
 * stored (lib/day.ts `milkTab`), Meals once the child eats (lib/food-day.ts `eatsNow`).
 */
export function FeedingSwitch({ current }: { current: "milk" | "meals" }) {
  const link = (key: "milk" | "meals", label: string) => (
    <Link prefetch={false} href={`/baby/${key}`} aria-current={current === key ? "page" : undefined}>
      {label}
    </Link>
  );
  return (
    <nav className="segmented" aria-label="Milk or meals">
      {link("milk", "Milk")}
      {link("meals", "Meals")}
    </nav>
  );
}
