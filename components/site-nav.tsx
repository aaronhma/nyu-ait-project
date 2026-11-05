import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import { AccountMenu } from "@/components/account-menu";
import { ThemeToggle } from "@/components/theme-toggle";

const APP_LINKS = [
  ["/dashboard", "Dashboard"],
  ["/markets", "Markets"],
  ["/portfolio", "Portfolio"],
  ["/watchlists", "Watchlists"],
  ["/alerts", "Alerts"],
  ["/accounts", "Accounts"],
] as const;

const linkClass =
  "rounded-sm text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function SiteNav({ user }: { user: CurrentUser | null }) {
  return (
    <header className="border-b border-line bg-paper">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="rounded-sm text-lg font-semibold tracking-tight text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Polytrading
        </Link>
        <nav className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {user ? (
            APP_LINKS.map(([href, label]) => (
              <Link key={href} href={href} className={linkClass}>
                {label}
              </Link>
            ))
          ) : (
            <Link href="/markets" className={linkClass}>
              Markets
            </Link>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {user ? (
            <AccountMenu name={user.username ?? "Account"} />
          ) : (
            <>
              <ThemeToggle />
              <Link
                href="/login"
                className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Sign in
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
