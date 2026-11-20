import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import { AccountMenu } from "@/components/account-menu";
import { AlertsBell } from "@/components/alerts-bell";
import { BalanceProvider, NavBalance } from "@/components/balance";
import { Logo } from "@/components/logo";
import { NavLinks } from "@/components/nav-links";

export function SiteNav({ user }: { user: CurrentUser | null }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {/* The margins take back the clear space at the file's sides, so the
              letters start at the page's edge. Phones get the smaller size,
              which keeps the bar on one row. */}
          <Logo height={32} eager className="-mr-[3px] -ml-1 h-7 sm:h-8" />
        </Link>
        <NavLinks signedIn={user != null} />
        {user ? (
          // The time tells the balance the server drew the bar again, which it
          // does whenever a page refreshes its data.
          <BalanceProvider renderedAt={Date.now()}>
            <div className="ml-auto flex items-center gap-2 sm:gap-3">
              <NavBalance />
              <AlertsBell />
              <AccountMenu name={user.username ?? "Account"} />
            </div>
          </BalanceProvider>
        ) : (
          <div className="ml-auto flex items-center gap-3">
            <Link
              href="/login"
              className="pressable rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Sign in
            </Link>
            <AccountMenu name={null} />
          </div>
        )}
      </div>
    </header>
  );
}
