import Link from "next/link";
import { HeroBackdrop } from "@/components/hero-backdrop";

export default function HomePage() {
  // The hero fills the window below the nav (about 4rem tall): -my-6 cancels
  // the layout's padding, and the backdrop breaks out to the full window width.
  // The blurred pill behind the text keeps it readable over the animation.
  return (
    <section className="relative isolate -my-6 grid min-h-[calc(100svh-4rem)] place-items-center py-16">
      <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2">
        <HeroBackdrop />
      </div>
      <div className="relative max-w-xl text-center before:absolute before:-inset-x-10 before:-inset-y-8 before:-z-10 before:rounded-full before:bg-canvas/70 before:blur-2xl">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Polytrading</h1>
        <p className="mt-4 text-lg leading-relaxed text-balance text-muted">
          The world&apos;s best prediction market trading terminal. Search Kalshi and Polymarket on one
          platform with live order books, watchlists, price alerts, paper trading, and more.
        </p>
        <Link
          href="/markets"
          className="pressable mt-8 inline-flex rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          Browse markets
        </Link>
      </div>
    </section>
  );
}
