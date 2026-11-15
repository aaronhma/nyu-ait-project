"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Bone } from "@/components/skeleton";
import { formatBalance } from "@/lib/markets/format";
import type { Balance } from "@/lib/trading/portfolio";

// How often the balance is asked for again, while the tab is showing.
const EVERY = 30_000;

// `balance` is null until the first load. `failed` says the last load did not
// arrive, which only shows when there is no earlier balance to keep.
type Loaded = { balance: Balance | null; failed: boolean };

const BalanceContext = createContext<Loaded>({ balance: null, failed: false });

// Keeps the signed-in user's balance current for the nav bar. It loads when
// the bar first shows, every half minute after that, and whenever the server
// renders the bar again. That is each time a page refreshes its data: after a
// trade, and every few seconds on the pages that update themselves. So the
// bar never shows an older balance than the page under it.
export function BalanceProvider({ renderedAt, children }: { renderedAt: number; children: ReactNode }) {
  const [loaded, setLoaded] = useState<Loaded>({ balance: null, failed: false });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch("/api/balance", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("balance");
        const next = (await response.json()) as Balance;
        // A slow response can land after a newer one.
        setLoaded(({ balance }) => ({
          balance: balance && balance.fetchedAt > next.fetchedAt ? balance : next,
          failed: false,
        }));
      } catch {
        if (!controller.signal.aborted) setLoaded(({ balance }) => ({ balance, failed: true }));
      }
    }
    function loadIfShowing() {
      if (!document.hidden) void load();
    }

    void load();
    const id = window.setInterval(loadIfShowing, EVERY);
    // Coming back to the tab catches up on what it missed.
    document.addEventListener("visibilitychange", loadIfShowing);
    return () => {
      controller.abort();
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", loadIfShowing);
    };
  }, [renderedAt]);

  return <BalanceContext value={loaded}>{children}</BalanceContext>;
}

// What everything is worth, cash included. Null until it has loaded.
export function usePortfolioValue() {
  const { balance } = useContext(BalanceContext);
  return balance && balance.cash + balance.positionsValue;
}

// The nav bar's balance: what the portfolio is worth, and how much of that is
// cash to trade with. It links to the portfolio. Phones have no room for it,
// so there the account menu shows the value. Cash also steps aside where the
// bar is at its fullest: every page link, in a window barely wide enough for
// them, where it would push the bar onto a second line.
export function NavBalance() {
  const { balance, failed } = useContext(BalanceContext);
  const pending = balance == null && !failed;

  return (
    <Link
      href="/portfolio"
      className="flex h-9 items-center gap-4 rounded-md px-2 hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-sm:hidden"
    >
      <Figure label="Portfolio" value={balance && balance.cash + balance.positionsValue} pending={pending} />
      <Figure label="Cash" value={balance && balance.cash} pending={pending} className="lg:max-[68rem]:hidden" />
    </Link>
  );
}

function Figure({
  label,
  value,
  pending,
  className = "",
}: {
  label: string;
  value: number | null;
  pending: boolean;
  className?: string;
}) {
  return (
    <span className={`grid ${className}`}>
      <span className="text-[0.6875rem] leading-4 font-medium text-muted">{label}</span>
      {pending ? (
        // As tall as the figure it stands in for, so the bar doesn't shift.
        <Bone className="my-0.5 h-3 w-16" />
      ) : (
        <span className="num text-sm leading-4 font-semibold text-ink">{formatBalance(value)}</span>
      )}
    </span>
  );
}
