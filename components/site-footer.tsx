import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-wrap items-baseline justify-between gap-x-8 gap-y-2 px-4 py-10 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="rounded-sm text-2xl font-semibold tracking-tight text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Polytrading
        </Link>
        <p className="text-base text-muted">The world&apos;s best prediction market trading terminal.</p>
      </div>
    </footer>
  );
}
