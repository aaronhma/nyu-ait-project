"use client";

import { GradientASCII } from "@/components/gradient-ascii";
import { useDarkTheme } from "@/lib/theme";

// The home page's animated background. On the light theme it draws as a wash
// with darker characters, which suits a light page.
export function HeroBackdrop() {
  const dark = useDarkTheme();
  return <GradientASCII lightMode={!dark} />;
}
