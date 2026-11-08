import { Bell, Bookmark, BriefcaseBusiness, ChartCandlestick, LayoutDashboard, Wallet, type LucideIcon } from "lucide-react";

// The app's pages, in nav order. Visitors only get Markets. On small screens
// the nav keeps just Markets and the rest move into the account menu.
export const APP_LINKS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/markets", label: "Markets", icon: ChartCandlestick },
  { href: "/portfolio", label: "Portfolio", icon: BriefcaseBusiness },
  { href: "/watchlists", label: "Watchlists", icon: Bookmark },
  { href: "/alerts", label: "Alerts", icon: Bell },
  { href: "/accounts", label: "Accounts", icon: Wallet },
];

// A page's link is current on the page itself and on any page under it, like
// a market under Markets.
export function isCurrentPage(href: string, pathname: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
