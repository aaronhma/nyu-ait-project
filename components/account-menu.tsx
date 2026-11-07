"use client";

import { useEffect } from "react";
import { logout } from "@/app/auth/actions";
import { Menu, MenuItem } from "@/components/menu";
import { toggleTheme } from "@/components/theme-toggle";
import { forgetPendingEmail } from "@/lib/pending-email";

export function AccountMenu({ name }: { name: string }) {
  // Signed in, so any pending sign-in link is done.
  useEffect(() => forgetPendingEmail(), []);

  return (
    <Menu
      label="Account"
      trigger={name.trim().charAt(0).toUpperCase() || "?"}
      triggerClassName="grid size-9 place-items-center rounded-full bg-accent text-sm font-medium text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <MenuItem>
        Odds format
        <span className="ml-auto text-muted">
          <span>Error</span>
        </span>
      </MenuItem>
      <MenuItem onSelect={toggleTheme}>
        Theme
        <span className="ml-auto text-muted">
          <span className="dark:hidden">Light</span>
          <span className="hidden dark:inline">Dark</span>
        </span>
      </MenuItem>
      <MenuItem onSelect={() => void logout()}>Sign out</MenuItem>
    </Menu>
  );
}
