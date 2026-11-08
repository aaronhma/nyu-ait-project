"use client";

import {
  Bitcoin,
  ChartLine,
  Clapperboard,
  CloudSun,
  Landmark,
  Shapes,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { ListedEvent, Picture } from "@/lib/markets/types";

const CATEGORY_ICONS: Record<ListedEvent["categoryKey"], LucideIcon> = {
  politics: Landmark,
  economics: ChartLine,
  sports: Trophy,
  crypto: Bitcoin,
  culture: Clapperboard,
  climate: CloudSun,
  other: Shapes,
};

// A square tile. The hairline is drawn over the picture, so white artwork
// keeps an edge on a light page. Pictures sit beside their own names, so
// screen readers skip them.
const tile =
  "relative shrink-0 overflow-hidden bg-canvas after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-ink/10 after:ring-inset";

// The event's artwork; for a head-to-head game, both sides' logos; failing
// both, its category's icon.
export function EventImage({
  event,
  className,
}: {
  event: Pick<ListedEvent, "images" | "categoryKey">;
  className: string;
}) {
  const [first, second] = event.images;
  const Icon = CATEGORY_ICONS[event.categoryKey];
  const icon = (
    <span className="grid size-full place-items-center text-muted">
      <Icon className="size-1/2" strokeWidth={1.75} />
    </span>
  );

  return (
    <span aria-hidden className={`${tile} ${className}`}>
      {first && second ? (
        <>
          <Img picture={first} className="absolute top-[6%] left-[6%] size-[60%]" fallback={null} />
          <Img picture={second} className="absolute right-[6%] bottom-[6%] size-[60%]" fallback={null} />
        </>
      ) : first ? (
        <Img picture={first} className="size-full" fallback={icon} />
      ) : (
        icon
      )}
    </span>
  );
}

// An outcome's picture, or its initials where it has none.
export function OutcomeImage({
  picture,
  label,
  className,
}: {
  picture: Picture | null;
  label: string;
  className: string;
}) {
  const initials = (
    <span className="grid size-full place-items-center text-[length:38cqw] leading-none font-semibold text-muted">
      {initialsOf(label)}
    </span>
  );
  return (
    <span aria-hidden className={`${tile} @container ${className}`}>
      {picture ? <Img picture={picture} className="size-full" fallback={initials} /> : initials}
    </span>
  );
}

// Art tucked into a card's top right corner: the first of `pictures` that
// loads, else the category's icon, else nothing. It fades out toward the
// card's text and drifts in on hover. The card must be a `group` and
// `relative isolate overflow-hidden`.
export function CornerImage({
  pictures,
  categoryKey,
  className,
}: {
  pictures: Picture[];
  categoryKey: ListedEvent["categoryKey"];
  className: string;
}) {
  const Icon = categoryKey === "other" ? null : CATEGORY_ICONS[categoryKey];
  const icon = Icon ? <Icon className="size-full p-3 text-muted/35" strokeWidth={1.25} /> : null;
  // Each picture falls back to the next one.
  const art = pictures.reduceRight<ReactNode>(
    (fallback, picture) => <Img picture={picture} className="size-full" fallback={fallback} />,
    icon,
  );
  if (!art) return null;

  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute -z-10 rotate-6 transition-transform duration-500 ease-out group-hover:-translate-x-2 group-hover:translate-y-2 group-hover:scale-105 group-hover:rotate-0 motion-reduce:transition-none ${className}`}
    >
      <span className="block size-full overflow-hidden rounded-2xl [mask-image:linear-gradient(225deg,#000_40%,transparent_85%)]">
        {art}
      </span>
    </span>
  );
}

// Whether any outcome has a picture. Lists without any (price ladders, dates)
// leave the picture column out rather than fill it with initials.
export function anyPictured(contracts: { image: Picture | null }[]) {
  return contracts.some((contract) => contract.image != null);
}

// "Gavin Newsom" -> "GN", "Above 4.25%" -> "A4".
function initialsOf(label: string) {
  return label
    .split(/\s+/)
    .map((word) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? "")
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

// Under the dark theme, the dark version where the venue makes one. Lazy
// images that are hidden are never fetched, so only one of the two loads.
function Img({ picture, className, fallback }: { picture: Picture; className: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === picture.src) return fallback;
  const fail = () => setFailed(picture.src);

  return (
    <>
      <Source src={picture.src} className={`${className} ${picture.dark ? "block dark:hidden" : "block"}`} onError={fail} />
      {picture.dark && <Source src={picture.dark} className={`${className} hidden dark:block`} onError={fail} />}
    </>
  );
}

function Source({ src, className, onError }: { src: string; className: string; onError: () => void }) {
  return (
    // Venue images come from many hosts, so they skip Next's optimizer, which
    // needs each host listed ahead of time.
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      draggable={false}
      onError={onError}
      className={`object-contain ${className}`}
    />
  );
}
