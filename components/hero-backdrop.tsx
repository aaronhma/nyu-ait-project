"use client";

import { GradientASCII } from "@/components/gradient-ascii";
import { useDarkTheme } from "@/lib/theme";

// The site's two teals: its accent on the light theme and on the dark one
// (--color-accent in app/globals.css). A canvas can't read CSS variables, so
// they are repeated here and kept in step by hand.
const DEEP_TEAL = "#0a5c64";
const PALE_TEAL = "#8fd6dd";

// The colors the light passes through, from the edge of the shadow, through
// the bright spot at the top, out to the far corners.
//
// On the dark page it rises in deep teal, to a near-white core ringed in the
// pale accent. On the light page it rises pale, so the dark text over it
// stays easy to read. Both deepen to the deep teal in the corners. The near
// whites are the themes' own: the text on an accent button, and the paper.
const DARK_PAGE = [DEEP_TEAL, "#f4fbfb", PALE_TEAL, DEEP_TEAL];
const LIGHT_PAGE = [PALE_TEAL, "#f7fafb", PALE_TEAL, DEEP_TEAL];

// The home page's animated background, in the site's own colors. On the light
// theme it draws as a wash with darker characters, which suits a light page.
export function HeroBackdrop() {
  const dark = useDarkTheme();
  return <GradientASCII colors={dark ? DARK_PAGE : LIGHT_PAGE} lightMode={!dark} />;
}
