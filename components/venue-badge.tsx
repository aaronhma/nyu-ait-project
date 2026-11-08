import { VENUE_LABELS, type Platform } from "@/lib/markets/types";

export function VenueBadge({ platform }: { platform: Platform }) {
  return (
    <span className="rounded-full border border-line px-2 py-0.5 text-xs font-medium whitespace-nowrap text-muted uppercase">
      {VENUE_LABELS[platform]}
    </span>
  );
}
