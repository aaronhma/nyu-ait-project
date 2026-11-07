import Link from "next/link";

export default function HomePage() {
  return (
    <section className="max-w-xl py-8 sm:py-16">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
        Polytrading
      </h1>
      <p className="mt-4 text-lg leading-relaxed text-muted">
        The world&apos;s best prediction market trading terminal. Search Kalshi
        and Polymarket on one platform with live order books, watchlists, price
        alerts, paper trading, and more.
      </p>
      <Link
        href="/markets"
        className="pressable mt-8 inline-flex rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        Browse markets
      </Link>
    </section>
  );
}
