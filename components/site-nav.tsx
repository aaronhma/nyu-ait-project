import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import { AccountMenu } from "@/components/account-menu";
import { NavLinks } from "@/components/nav-links";

export function SiteNav({ user }: { user: CurrentUser | null }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="rounded-sm text-lg font-semibold tracking-tight text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Polytrading
        </Link>
        <NavLinks signedIn={user != null} />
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
