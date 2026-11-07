import { useSyncExternalStore } from "react";

export type ThemeChoice = "system" | "light" | "dark";

// The saved theme. With none saved the page follows the system: the boot
// script in lib/theme-boot.ts applies it before paint and when it changes.
export function savedTheme(): ThemeChoice {
  const saved = localStorage.getItem("theme");
  return saved === "light" || saved === "dark" ? saved : "system";
}

export function setTheme(choice: ThemeChoice) {
  if (choice === "system") localStorage.removeItem("theme");
  else localStorage.setItem("theme", choice);
  const dark = choice === "dark" || (choice === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

// Whether the page is dark, kept current as the theme changes. For colors CSS
// can't reach, like those drawn on a canvas.
export function useDarkTheme() {
  return useSyncExternalStore(watchTheme, isDark, () => false);
}

function watchTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}

function isDark() {
  return document.documentElement.classList.contains("dark");
}
