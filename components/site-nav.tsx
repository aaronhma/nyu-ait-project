import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import { AccountMenu } from "@/components/account-menu";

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
  // Visitors only get the public markets page.
  const links = APP_LINKS.filter(([href]) => user || href === "/markets");

  return (
    <header className="border-b border-line bg-paper">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="rounded-sm text-lg font-semibold tracking-tight text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Polytrading
        </Link>
        <nav className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className={linkClass}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {!user && (
            <Link
              href="/login"
              className="pressable rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Sign in
            </Link>
          )}
          <AccountMenu name={user ? (user.username ?? "Account") : null} />
        </div>
      </div>
    </header>
  );
}
