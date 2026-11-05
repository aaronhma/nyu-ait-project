import Link from "next/link";
import { logout } from "@/app/auth/actions";
import type { CurrentUser } from "@/lib/auth";

const APP_LINKS = [
  ["/dashboard", "Dashboard"],
  ["/markets", "Markets"],
  ["/portfolio", "Portfolio"],
  ["/watchlists", "Watchlists"],
  ["/alerts", "Alerts"],
  ["/accounts", "Accounts"],
] as const;

export function SiteNav({ user }: { user: CurrentUser | null }) {
  return (
    <nav className="flex items-center gap-5 border-b border-line px-6 py-3">
      <Link href="/" className="font-bold text-ink">
        Polytrading
      </Link>
      {user ? (
        <>
          {APP_LINKS.map(([href, label]) => (
            <Link key={href} href={href} className="text-muted hover:text-ink">
              {label}
            </Link>
          ))}
          <form action={logout} className="ml-auto flex items-center gap-4">
            <span>{user.username ?? "Account"}</span>
            <button type="submit" className="text-muted hover:text-ink">
              Log out
            </button>
          </form>
        </>
      ) : (
        <>
          <Link href="/markets" className="text-muted hover:text-ink">
            Markets
          </Link>
          <span className="ml-auto flex items-center gap-4">
            <Link href="/login" className="text-muted hover:text-ink">
              Log in
            </Link>
            <Link href="/register" className="text-muted hover:text-ink">
              Sign up
            </Link>
          </span>
        </>
      )}
    </nav>
  );
}
