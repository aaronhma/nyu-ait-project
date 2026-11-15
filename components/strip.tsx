"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

// A row of cards that scrolls sideways under a heading, as wide as the
// window. A finger or a trackpad drags it, Tab walks through the cards, and
// the round buttons at its sides page through it for a mouse with no sideways
// wheel. Cards line up with the page's text when the row is at rest, and fade
// and blur away toward the window's edges as they scroll off.
//
// `children` are the cards, each an <li> with a width of its own and
// `shrink-0 snap-start`.
//
// With cards in `before` too, the row has two halves and starts between
// them: the first of `children` rests near the left, where every card comes
// to rest, and the last of `before` shows past it at the window's edge.
export function Strip({ heading, before, children }: { heading: ReactNode; before?: ReactNode; children: ReactNode }) {
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  // Whether there is nothing more to scroll to on each side. Until measured,
  // the row is taken to start at its left, or between its halves, with more to its right.
  const [ends, setEnds] = useState({ start: !before, end: false });

  // Before paint, and without the smooth scrolling the row otherwise has, so
  // it is never seen anywhere but where it starts.
  useLayoutEffect(() => {
    const list = listRef.current;
    const middle = list && middleOf(list);
    if (middle) list.scrollTo({ left: restOf(list, middle), behavior: "instant" });
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      // A pixel of slack: a scrolled position is not always a whole number.
      const start = list.scrollLeft <= 1;
      const end = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1;
      setEnds((last) => (last.start === start && last.end === end ? last : { start, end }));
    };
    measure();
    list.addEventListener("scroll", measure, { passive: true });
    // The cards that fit change with the window.
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => {
      list.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, []);

  function page(direction: 1 | -1) {
    const list = listRef.current;
    if (!list) return;
    const style = getComputedStyle(list);
    // Most of what shows between the page's margins, so the last card in
    // sight is still there after the move.
    const goal = list.scrollLeft + direction * (list.clientWidth - 2 * parseFloat(style.paddingLeft)) * 0.8;
    // It stops where a card comes to rest: the one nearest the goal. Worked
    // out here, since not every browser snaps a scroll it did not start.
    const inset = parseFloat(style.scrollPaddingLeft) || 0;
    const stops = [...list.children].map((item) => (item as HTMLElement).offsetLeft - inset);
    const nearest = stops.reduce((best, stop) => (Math.abs(stop - goal) < Math.abs(best - goal) ? stop : best), goal);
    list.scrollTo({ left: nearest });
  }

  return (
    // --edge is how far the page's text sits from the window's edge: the
    // layout's padding, plus its margin once the window outgrows its 80rem.
    // --fade is how much of each edge the cards fade out over.
    <div className="[--edge:max(1rem,calc(50vw-39rem))] [--fade:max(var(--edge),1.5rem)] sm:[--edge:max(1.5rem,calc(50vw-38.5rem))] lg:[--edge:max(2rem,calc(50vw-38rem))]">
      {heading}
      <div className="relative -mx-(--edge) mt-4">
        {/* It scrolls sideways only: never down, and reaching either end does
            not carry on into the browser's swipe back or forward. The bar is
            hidden, as the cards fading off the edge show there is more. An
            edge fades only while cards are hidden past it. A card comes to
            rest a little in from the left edge, so part of the one before it
            shows there, clear of the button. */}
        <ul
          ref={listRef}
          id={listId}
          data-start={ends.start || undefined}
          data-end={ends.end || undefined}
          className="strip-fade relative flex snap-x snap-mandatory scroll-pr-(--edge) scroll-pl-[max(var(--edge),3rem)] gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain px-(--edge) py-1 [scrollbar-width:none] motion-safe:scroll-smooth sm:scroll-pl-[max(var(--edge),9rem)] [&::-webkit-scrollbar]:hidden"
        >
          {before}
          {/* Marks where the two halves meet: no width, set in the gap
              between them. Where the browser can, the row opens here straight
              from the page's HTML, before any script runs. */}
          {before && (
            <li aria-hidden data-middle className="-mx-1.5 w-0 shrink-0 [scroll-initial-target:nearest]" />
          )}
          {children}
        </ul>
        <Blur side="left" shown={!ends.start} />
        <Blur side="right" shown={!ends.end} />
        <Arrow side="left" controls={listId} shown={!ends.start} onPress={() => page(-1)} />
        <Arrow side="right" controls={listId} shown={!ends.end} onPress={() => page(1)} />
      </div>
    </div>
  );
}

// The marker between a row's two halves, if it has them.
function middleOf(list: HTMLElement) {
  return list.querySelector<HTMLElement>(":scope > [data-middle]");
}

// Where a row with two halves starts: with the second half's first card at
// rest, like any card after a scroll.
function restOf(list: HTMLElement, middle: HTMLElement) {
  const first = (middle.nextElementSibling as HTMLElement | null) ?? middle;
  return first.offsetLeft - (parseFloat(getComputedStyle(list).scrollPaddingLeft) || 0);
}

// Softens the cards as they near the window's edge, more the nearer they
// get. It feathers out on every side, so it has no outline of its own.
function Blur({ side, shown }: { side: "left" | "right"; shown: boolean }) {
  return (
    <span
      aria-hidden
      className={`strip-blur pointer-events-none absolute inset-y-0 w-(--fade) backdrop-blur-[6px] transition-opacity duration-200 motion-reduce:transition-none ${
        side === "left" ? "left-0" : "right-0 -scale-x-100"
      } ${shown ? "" : "opacity-0"}`}
    />
  );
}

// A round button beside the cards, in the page's margin where there is one.
// It shows a chevron, which grows a tail into a full arrow under the pointer
// or the keyboard's focus. It is gone when there is nothing more its way, and
// on phones, where a finger does the scrolling.
function Arrow({
  side,
  controls,
  shown,
  onPress,
}: {
  side: "left" | "right";
  controls: string;
  shown: boolean;
  onPress: () => void;
}) {
  const ease = "duration-200 ease-out motion-reduce:transition-none";
  return (
    <button
      type="button"
      aria-controls={controls}
      disabled={!shown}
      onClick={onPress}
      className={`group absolute top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full border border-line bg-paper text-ink shadow-lg transition-[opacity,scale,border-color] hover:border-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-0 max-sm:hidden ${
        side === "left" ? "left-[max(1rem,calc(var(--edge)-4.5rem))]" : "right-[max(1rem,calc(var(--edge)-4.5rem))]"
      }`}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`size-6 ${side === "left" ? "-scale-x-100" : ""}`}
      >
        {/* The tail, drawn from the head backward. */}
        <path
          d="M19 12H5"
          pathLength={1}
          className={`transition-[stroke-dashoffset] [stroke-dasharray:1] [stroke-dashoffset:1] group-hover:[stroke-dashoffset:0] group-focus-visible:[stroke-dashoffset:0] ${ease}`}
        />
        {/* The head sits in the middle as a chevron, and moves forward to make room for the tail. */}
        <path
          d="m12 5 7 7-7 7"
          className={`-translate-x-[3.5px] transition-transform group-hover:translate-x-0 group-focus-visible:translate-x-0 ${ease}`}
        />
      </svg>
      <span className="sr-only">{side === "left" ? "Scroll back" : "Scroll forward"}</span>
    </button>
  );
}
