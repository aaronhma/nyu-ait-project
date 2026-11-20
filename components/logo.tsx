import Image from "next/image";
import logo from "@/public/logo.png";

// The Polytrading wordmark. The file is drawn in white with clear space around
// it, so it is inverted to black on the light theme; `white` keeps it white on
// a surface that is dark in both themes.
//
// `className` sets the height it is shown at. `height` is the tallest of
// those, in pixels, so the browser fetches a file no larger than it needs.
// `eager` is for a logo in view as the page opens.
export function Logo({
  height,
  white = false,
  eager = false,
  className = "",
}: {
  height: number;
  white?: boolean;
  eager?: boolean;
  className?: string;
}) {
  return (
    <Image
      src={logo}
      alt="Polytrading"
      sizes={`${Math.ceil((height * logo.width) / logo.height)}px`}
      loading={eager ? "eager" : "lazy"}
      // max-w-none: a parent narrower than the logo must not squash it.
      className={`w-auto max-w-none ${white ? "" : "invert dark:invert-0"} ${className}`}
    />
  );
}
