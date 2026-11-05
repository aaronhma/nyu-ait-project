import Link from "next/link";

export default function HomePage() {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Polytrading</h1>
      <p className="mt-3 max-w-2xl text-muted">
        The world&apos;s best prediction market trading terminal. Search Kalshi
        and Polymarket on one platform with live order books, watchlists, price
        alerts, paper trading, and more.
      </p>
      <p className="mt-6">
        <Link href="/markets" className="text-ink underline">
          Browse markets
        </Link>
      </p>
    </>
  );
}
