import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AlertsPanel, OpenOrdersPanel, PositionsPanel, WatchlistPanel } from "@/components/dashboard";
import { AutoRefresh } from "@/components/portfolio";
import { loadAlerts } from "@/lib/alerts/store";
import { getCurrentUser } from "@/lib/auth";
import { dashboardWatchlist } from "@/lib/dashboard";
import { formatDay, formatMoney, formatPnl } from "@/lib/markets/format";
import { VENUE_LABELS } from "@/lib/markets/types";
import { getOddsFormat } from "@/lib/odds";
import { PLATFORM_OF, syncPaper } from "@/lib/trading/paper";
import { loadPortfolio } from "@/lib/trading/portfolio";
import { listWatchlists, loadRows } from "@/lib/watchlists/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Dashboard - Polytrading" };

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

// The panel shows the largest positions. The portfolio has them all.
const POSITIONS_SHOWN = 8;

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard");

  // Fill resting orders and pay out settled markets before showing the book.
  await syncPaper(user.id);
  const odds = await getOddsFormat();
  const [portfolio, watching, alerts] = await Promise.all([
    // The tables here are compact, without pictures.
    loadPortfolio(undefined, odds, { pictures: false }),
    loadWatching(),
    loadAlerts(),
  ]);
  const fetchedAt = new Date().toISOString();
  const { accounts } = portfolio;
  const positions = [...portfolio.positions].sort((left, right) => right.value - left.value);
  // Which account a row belongs to only matters when there are several.
  const showAccount = accounts.length > 1;

  return (
    <section className="py-2">
      <AutoRefresh every={15_000} />
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-muted">
            {formatDay(fetchedAt)}
            <span className="px-2" aria-hidden>
              ·
            </span>
            all accounts
          </p>
        </div>
        <Link
          href="/markets"
          className={`pressable group inline-flex h-10 items-center gap-2 rounded-md border border-line bg-paper px-4 text-sm font-medium text-ink hover:border-muted ${ring}`}
        >
          Browse markets
          <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {accounts
          .filter((account) => account.kind === "paper")
          .map((account) => {
            const held = positions.filter((position) => position.accountId === account.id);
            const unrealized = held.reduce((total, position) => total + (position.pnl ?? 0), 0);
            return (
              <AccountCard key={account.id} title={account.label} tag="Simulated">
                <dl className="mt-2 grid gap-1.5 text-sm">
                  <Figure label="Cash" value={formatMoney(account.cash)} />
                  <Figure
                    label="Positions"
                    value={formatMoney(held.reduce((total, position) => total + position.value, 0))}
                  />
                  <Figure label="Unrealized P&L" value={formatPnl(unrealized)} tone={tone(unrealized)} />
                </dl>
              </AccountCard>
            );
          })}
        {(["kalshi", "polymarket"] as const).map((kind) => {
          const linked = accounts.filter((account) => account.kind === kind);
          if (linked.length === 0) {
            return (
              <AccountCard key={kind} title={VENUE_LABELS[PLATFORM_OF[kind]]}>
                <p className="mt-2 text-sm text-muted">Not connected</p>
                <Link
                  href="/accounts"
                  className={`pressable mt-3 inline-flex h-9 items-center rounded-md border border-line px-3.5 text-sm font-medium text-ink hover:border-muted ${ring}`}
                >
                  Connect account
                </Link>
              </AccountCard>
            );
          }
          return linked.map((account) => (
            <AccountCard key={account.id} title={account.label}>
              <p className="mt-2 text-sm text-muted">Connected</p>
            </AccountCard>
          ));
        })}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <WatchlistPanel lists={watching.lists} active={watching.active} rows={watching.rows} fetchedAt={fetchedAt} />
        <OpenOrdersPanel rows={portfolio.openOrders} showAccount={showAccount} />
        <PositionsPanel rows={positions.slice(0, POSITIONS_SHOWN)} total={positions.length} showAccount={showAccount} />
        <AlertsPanel initial={alerts} />
      </div>
    </section>
  );
}

// The user's watchlists, and the rows of the one the dashboard shows.
async function loadWatching() {
  const lists = await listWatchlists();
  const active = await dashboardWatchlist(lists);
  return { lists, active, rows: active ? await loadRows(active.id) : [] };
}

function AccountCard({ title, tag, children }: { title: string; tag?: string; children: ReactNode }) {
  return (
    <article className="min-w-0 rounded-md border border-line bg-paper px-4 py-3">
      <h2 className="flex items-center gap-2 font-semibold">
        <span className="min-w-0 truncate">{title}</span>
        {tag && (
          <span className="rounded border border-line px-1.5 py-px text-[0.6875rem] leading-4 font-medium tracking-wide text-muted uppercase">
            {tag}
          </span>
        )}
      </h2>
      {children}
    </article>
  );
}

function Figure({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className={`num ${tone}`}>{value}</dd>
    </div>
  );
}

// Green for gains, red for losses, plain for anything that rounds to $0.00.
function tone(value: number) {
  if (Math.abs(value) < 0.005) return "";
  return value > 0 ? "text-bid" : "text-ask";
}
