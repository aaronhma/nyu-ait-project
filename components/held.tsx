import { Ticket } from "lucide-react";
import type { ReactNode } from "react";
import { formatCount } from "@/lib/markets/format";
import type { Side } from "@/lib/trading/pricing";

// "You hold 10 YES", "You hold 10 YES and 4 NO". Null when nothing is held.
export function heldLabel(held: { side: Side; quantity: number }[]): string | null {
  const sides = (["yes", "no"] as const).flatMap((side) => {
    const quantity = held.filter((holding) => holding.side === side).reduce((total, holding) => total + holding.quantity, 0);
    return quantity > 0 ? [`${formatCount(quantity)} ${side.toUpperCase()}`] : [];
  });
  return sides.length > 0 ? `You hold ${sides.join(" and ")}` : null;
}

// A ticket on a picture's bottom right corner: the user holds this outcome.
// It wraps the picture, whose tile clips anything drawn over its edge. `ring`
// is the color behind the picture, so the badge looks cut out of it.
export function HeldPicture({
  label,
  ring = "ring-paper",
  className = "",
  children,
}: {
  label: string | null;
  ring?: string;
  className?: string;
  children: ReactNode;
}) {
  if (!label) return children;
  return (
    <span className={`relative flex shrink-0 ${className}`}>
      {children}
      <span
        role="img"
        aria-label={label}
        title={label}
        className={`absolute -right-1.5 -bottom-1.5 grid size-5 place-items-center rounded-full bg-accent text-accent-ink ring-2 ${ring}`}
      >
        <Ticket aria-hidden className="size-3" strokeWidth={2.25} />
      </span>
    </span>
  );
}

// The same ticket on a trade button's top right corner, like a notification
// badge, for a side the user holds. The button must be `relative` and says
// what is held in its own label or title. `ring` is the color behind it.
export function HeldBadge({ ring = "ring-paper" }: { ring?: string }) {
  return (
    <span
      aria-hidden
      className={`absolute -top-2 -right-2 grid size-5 place-items-center rounded-full bg-accent text-accent-ink ring-2 ${ring}`}
    >
      <Ticket className="size-3" strokeWidth={2.25} />
    </span>
  );
}
