"use client";

import { useEffect, useRef } from "react";

// Each bar's height: an arch, tallest in the middle.
const BARS = [0.5, 0.68, 0.82, 0.92, 0.98, 1, 0.98, 0.92, 0.82, 0.68, 0.5];

// Bars of soft light behind the footer's wordmark. They stand on the foot of
// the footer and rise as it scrolls into the window: flat while its top edge
// is still at the fold, and at the page's end taller than the footer, their
// tips past its top border and over the last of the page. Their look is in
// app/globals.css.
export function FooterRays() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const rays = ref.current;
    const footer = rays?.closest("footer");
    if (!rays || !footer) return;
    let frame = 0;

    const update = () => {
      frame = 0;
      // How much of the footer is in the window, from none to all of it.
      const { top, height } = footer.getBoundingClientRect();
      const risen = Math.min(1, Math.max(0, (window.innerHeight - top) / height));
      rays.style.setProperty("--risen", risen.toFixed(3));
      // Not drawn at all until there is something to see.
      rays.style.visibility = risen > 0 ? "visible" : "hidden";
    };
    // At most once a frame, however often the page scrolls.
    const queue = () => {
      frame ||= requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    // The page grows and shrinks as its content loads and as pages change.
    const observer = new ResizeObserver(queue);
    observer.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      observer.disconnect();
    };
  }, []);

  return (
    // The window the rays show through: as wide as the footer, standing on
    // its foot, and taller than it by two fifths, which is how far the tallest
    // bars reach past its top border. It cuts off what hangs below the page.
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[140%] overflow-hidden print:hidden"
    >
      {/* Hidden until the first measure. It hangs a little below the footer,
          so the blur doesn't thin the light out along the bottom edge. */}
      <div ref={ref} className="footer-rays invisible absolute inset-x-0 top-0 -bottom-6 flex items-end">
        {BARS.map((height, index) => (
          // Each overlaps its neighbors a little, so no gap shows between them.
          <span key={index} className="-mx-[0.5%] flex-1" style={{ height: `${height * 100}%` }} />
        ))}
      </div>
    </div>
  );
}
