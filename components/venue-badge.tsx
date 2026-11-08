import { VENUE_LABELS, type Platform } from "@/lib/markets/types";

const SHORT: Record<Platform, string> = { kalshi: "Kalshi", polymarketus: "Poly US" };

export function VenueBadge({ platform, short = false }: { platform: Platform; short?: boolean }) {
  return (
    <span
      title={VENUE_LABELS[platform]}
      className="inline-flex shrink-0 items-center rounded border border-line px-1.5 py-px text-[0.6875rem] leading-4 font-medium tracking-wide whitespace-nowrap text-muted uppercase"
    >
      {short ? SHORT[platform] : VENUE_LABELS[platform]}
    </span>
  );
}
