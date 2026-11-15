"use client";

import { useEffect, useRef } from "react";

// How much scrolling the rays take to rise, in px. A page with less than that
// to scroll spreads the rise over all of it.
const REACH = 520;
// A page that scrolls less than this is not worth the show.
const SHORT = 64;
// Each bar's height: an arch, tallest in the middle.
const BARS = [0.5, 0.68, 0.82, 0.92, 0.98, 1, 0.98, 0.92, 0.82, 0.68, 0.5];

// Bars of soft light that rise from the foot of the window as a page nears
// its end, behind the footer. They are tied to the last stretch of scrolling,
// not to the footer coming into view: the footer is short, and on a page too
// short to scroll it is always in view, where a wall of light would sit over
// the page for good. Their look is in app/globals.css.
export function FooterRays() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const rays = ref.current;
    if (!rays) return;
    let frame = 0;

    const update = () => {
      frame = 0;
      // How far the page scrolls in all, and how far is left to its end.
      const most = document.documentElement.scrollHeight - window.innerHeight;
      const left = most - window.scrollY;
      const risen = most < SHORT ? 0 : Math.min(1, Math.max(0, 1 - left / Math.min(most, REACH)));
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
    // Hidden until the first measure. It hangs a little below the window, so
    // the blur doesn't thin the light out along the bottom edge.
    <div
      ref={ref}
      aria-hidden
      className="footer-rays pointer-events-none invisible fixed inset-x-0 -bottom-6 z-5 flex h-[min(62svh,36rem)] items-end print:hidden"
    >
      {BARS.map((height, index) => (
        // Each overlaps its neighbors a little, so no gap shows between them.
        <span key={index} className="-mx-[0.5%] flex-1" style={{ height: `${height * 100}%` }} />
      ))}
    </div>
  );
}
