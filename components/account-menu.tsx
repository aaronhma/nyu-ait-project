"use client";

import {
  BadgeCent,
  Circle,
  LogOut,
  MenuIcon,
  Monitor,
  Moon,
  Percent,
  SlidersHorizontal,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logout } from "@/app/auth/actions";
import { APP_LINKS, isCurrentPage } from "@/components/app-links";
import { usePortfolioValue } from "@/components/balance";
import { Menu, MenuItem, MenuLink, MenuRadioItem, MenuSeparator, SubMenu } from "@/components/menu";
import { useOddsFormat } from "@/components/odds";
import { formatBalance, type OddsFormat } from "@/lib/markets/format";
import { forgetPendingEmail } from "@/lib/pending-email";
import { savedTheme, setTheme, type ThemeChoice } from "@/lib/theme";

const ODDS_CHOICES: [OddsFormat, string, LucideIcon][] = [
  ["percent", "Percent", Percent],
  ["price", "Price", BadgeCent],
  ["decimal", "Decimal", Circle],
];

const THEME_CHOICES: [ThemeChoice, string, LucideIcon][] = [
  ["system", "System", Monitor],
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
];

export function AccountMenu({ name }: { name: string | null }) {
  const signedIn = name != null;
  const pathname = usePathname();
  const value = usePortfolioValue();

  // Signed in, so any pending sign-in link is done.
  useEffect(() => {
    if (signedIn) forgetPendingEmail();
  }, [signedIn]);

  return (
    <Menu
      label={signedIn ? "Account" : "Menu"}
      trigger={signedIn ? name.trim().charAt(0).toUpperCase() || "?" : <MenuIcon className="size-4" />}
      triggerClassName={`grid size-9 place-items-center focus-visible:outline-2 focus-visible:outline-offset-2 ${
        signedIn
          ? "rounded-full bg-accent text-sm font-medium text-accent-ink focus-visible:outline-ink"
          : "rounded-md border border-line text-ink focus-visible:outline-accent"
      }`}
    >
      {/* The pages the nav bar leaves out on small screens. Markets stays there.
          Phones have no room for the balance in the bar either, so Portfolio
          carries what it is worth. */}
      {signedIn && (
        <>
          {APP_LINKS.filter(({ href }) => href !== "/markets").map(({ href, label, icon }) => (
            <MenuLink
              key={href}
              href={href}
              icon={icon}
              current={isCurrentPage(href, pathname)}
              className="lg:hidden"
            >
              {label}
              {href === "/portfolio" && value != null && (
                <span className="num ml-auto text-xs text-muted sm:hidden">{formatBalance(value)}</span>
              )}
            </MenuLink>
          ))}
          <MenuSeparator className="lg:hidden" />
        </>
      )}
      <SubMenu icon={SlidersHorizontal} label="Odds format">
        <OddsChoices />
      </SubMenu>
      <SubMenu icon={Moon} label="Theme">
        <ThemeChoices />
      </SubMenu>
      {signedIn && (
        <>
          <MenuSeparator />
          <MenuItem icon={LogOut} onSelect={() => void logout()}>
            Sign out
          </MenuItem>
        </>
      )}
    </Menu>
  );
}

function OddsChoices() {
  const { format, choose } = useOddsFormat();
  return ODDS_CHOICES.map(([value, label, icon]) => (
    <MenuRadioItem key={value} icon={icon} checked={format === value} onSelect={() => choose(value)}>
      {label}
    </MenuRadioItem>
  ));
}

// Rendered only while the submenu is open, in the browser, so it can read the
// saved theme straight from storage.
function ThemeChoices() {
  const [current, setCurrent] = useState(savedTheme);
  return THEME_CHOICES.map(([value, label, icon]) => (
    <MenuRadioItem
      key={value}
      icon={icon}
      checked={current === value}
      onSelect={() => {
        setTheme(value);
        setCurrent(value);
      }}
    >
      {label}
    </MenuRadioItem>
  ));
}
