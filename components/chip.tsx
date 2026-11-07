import Link from "next/link";
import type { ReactNode } from "react";

// A pill link for filters and tabs. The active and inactive styles share no
// color classes: when two classes set the same property, the one Tailwind
// emits later in the stylesheet wins, whatever their order in className.
export function Chip({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`pressable rounded-full border px-3 py-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        active ? "border-ink bg-ink text-canvas" : "border-line text-ink hover:border-accent"
      }`}
    >
      {children}
    </Link>
  );
}
