"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { APP_LINKS, isCurrentPage } from "@/components/app-links";

type Underline = { left: number; width: number; slide: boolean };

// The nav bar's page links. The open page's link is underlined along the bottom
// of the bar, and the underline slides over as you move between pages.
export function NavLinks({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const [underline, setUnderline] = useState<Underline | null>(null);
  // Visitors only get the public markets page.
  const links = APP_LINKS.filter(({ href }) => signedIn || href === "/markets");
  const current = links.find(({ href }) => isCurrentPage(href, pathname))?.href;

  // Measured before paint, so the underline never shows under the old link.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    function measure(nav: HTMLElement) {
      const link = nav.querySelector<HTMLElement>("[aria-current='page']");
      // No page in the nav is open, or its link is hidden at this screen size.
      if (!link || link.offsetWidth === 0) {
        setUnderline(null);
        return;
      }
      // It slides only from one link to another. Coming back, it fades in in place.
      setUnderline((last) => ({ left: link.offsetLeft, width: link.offsetWidth, slide: last != null }));
    }

    measure(nav);
    // Links change width as the web font loads, and hide on small screens.
    const observer = new ResizeObserver(() => measure(nav));
    observer.observe(nav);
    return () => observer.disconnect();
  }, [current]);

  return (
    // Stretched over the bar's padding, so the links fill its height and the
    // underline sits on its bottom border.
    <nav ref={navRef} className="relative -my-3 flex gap-x-4 self-stretch text-sm">
      {links.map(({ href, label, icon: Icon }) => (
        // Small screens keep only Markets here; the account menu has the rest.
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          className={`group flex items-center text-muted outline-hidden transition-colors hover:text-ink aria-[current=page]:text-ink ${
            href === "/markets" ? "" : "max-lg:hidden"
          }`}
        >
          {/* The focus ring hugs the label, not the full height of the bar. */}
          <span className="flex items-center gap-1.5 rounded-sm group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-accent">
            <Icon aria-hidden className="size-4 shrink-0" />
            {label}
          </span>
        </Link>
      ))}
      {underline && (
        <span
          aria-hidden
          className={`pointer-events-none absolute -bottom-px left-0 h-0.5 rounded-full bg-accent duration-300 ease-out starting:opacity-0 motion-reduce:transition-none ${
            underline.slide ? "transition-[opacity,translate,width]" : "transition-opacity"
          }`}
          style={{ translate: `${underline.left}px`, width: underline.width }}
        />
      )}
    </nav>
  );
}
