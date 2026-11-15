import Link from "next/link";
import { FooterRays } from "@/components/footer-rays";

export function SiteFooter() {
  return (
    <>
      {/* Light that rises behind the footer as a page nears its end. The
          footer is lifted over it, so its own words stay crisp. */}
      <FooterRays />
      <footer className="relative z-10 mt-16 border-t border-line">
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
    </>
  );
}
