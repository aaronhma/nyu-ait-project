import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Chip } from "@/components/chip";
import { Activity, AutoRefresh, CancelOrder, ClosePosition, MarketLabel, SidePill } from "@/components/portfolio";
import { VenueBadge } from "@/components/venue-badge";
import { getCurrentUser } from "@/lib/auth";
import { formatCount, formatMoney, formatOdds, formatPnl, formatStamp } from "@/lib/markets/format";
import { getOddsFormat } from "@/lib/odds";
import { hasSupabaseSecret } from "@/lib/supabase/env";
import { syncPaper } from "@/lib/trading/paper";
import { loadPortfolio, type Listing, type TrackRecord } from "@/lib/trading/portfolio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Portfolio - Polytrading" };

const link =
  "rounded-sm text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export default async function PortfolioPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/portfolio");

  // Fill resting orders and pay out settled markets before showing the book.
  await syncPaper(user.id);
  const { account } = await searchParams;
  const odds = await getOddsFormat();
  const portfolio = await loadPortfolio(typeof account === "string" ? account : undefined, odds);
  const { summary, record, positions, openOrders } = portfolio;
  const tabs = [{ id: null, label: "All accounts" }, ...portfolio.accounts];
  // Which account a row belongs to only matters when several are shown together.
  const showAccount = portfolio.accountId == null && portfolio.accounts.length > 1;

  return (
    <section className="py-6">
      <AutoRefresh every={15_000} />
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <h1 className="text-3xl font-semibold tracking-tight">Portfolio</h1>
        <nav aria-label="Accounts" className="flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <Chip
              key={tab.id ?? "all"}
              href={tab.id ? `/portfolio?account=${tab.id}` : "/portfolio"}
              active={portfolio.accountId === tab.id}
            >
              {tab.label}
            </Chip>
          ))}
        </nav>
      </div>

      {!hasSupabaseSecret() && (
        <p role="alert" className="mt-4 max-w-2xl text-sm text-ask">
          Paper trading needs <code className="num">SUPABASE_SECRET_KEY</code> in{" "}
          <code className="num">.env.local</code> and the paper trading migration run in Supabase.
        </p>
      )}

      <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Cash" value={formatMoney(summary.cash)} />
        <Stat label="Positions value" value={formatMoney(summary.positionsValue)} />
        <Stat label="Unrealized P&L" value={formatPnl(summary.unrealized)} tone={tone(summary.unrealized)} />
        <Stat
          label="Realized P&L"
          value={formatPnl(summary.realized)}
          tone={tone(summary.realized)}
          hint="After fees"
        />
      </dl>

      <Record record={record} />

      <Panel title="Positions" count={`${positions.length} open`}>
        {positions.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted">
            No open positions.{" "}
            <Link href="/markets" className={link}>
              Find a market
            </Link>{" "}
            and buy YES or NO from its order ticket.
          </p>
        ) : (
          <Table
            minWidth="min-w-[780px]"
            headings={["Market", "Contracts", "Avg → Now", "Value", "P&L", ""]}
            numeric={[1, 2, 3, 4]}
          >
            {positions.map((position) => (
              <tr key={position.key} className="border-b border-line last:border-b-0">
                <Cell>
                  <MarketLabel row={position}>
                    <Sub row={position} side={position.side} account={showAccount ? position.account : null} />
                  </MarketLabel>
                </Cell>
                <Cell numeric>{formatCount(position.quantity)}</Cell>
                <Cell numeric>
                  <span className="text-muted">{formatOdds(position.average, odds)} →</span>{" "}
                  {formatOdds(position.mark, odds)}
                </Cell>
                <Cell numeric>
                  {formatMoney(position.value)}
                  <span className="block text-xs text-muted">cost {formatMoney(position.cost)}</span>
                </Cell>
                <Cell numeric tone={tone(position.pnl)}>
                  {formatPnl(position.pnl)}
                  {position.pnl != null && position.cost > 0 && (
                    <span className="block text-xs">{formatPercent(position.pnl / position.cost)}</span>
                  )}
                </Cell>
                <Cell>
                  <ClosePosition
                    accountId={position.accountId}
                    marketId={position.marketId}
                    side={position.side}
                    quantity={formatCount(position.quantity)}
                  />
                </Cell>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      <Panel title="Open orders" count={`${openOrders.length} resting`}>
        {openOrders.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted">
            No resting orders. Limit orders wait here until the market reaches your price.
          </p>
        ) : (
          <Table
            minWidth="min-w-[760px]"
            headings={["Market", "Order", "Filled", "TIF", "Placed", ""]}
            numeric={[2]}
          >
            {openOrders.map((order) => (
              <tr key={order.id} className="border-b border-line last:border-b-0">
                <Cell>
                  <MarketLabel row={order}>
                    <Sub row={order} side={order.side} account={showAccount ? order.account : null} />
                  </MarketLabel>
                </Cell>
                <Cell>{order.order}</Cell>
                <Cell numeric>{order.filled}</Cell>
                <Cell muted>{order.timeInForce}</Cell>
                <Cell muted>
                  <time dateTime={order.placedAt} title={`${formatStamp(order.placedAt)} ET`}>
                    {order.placedAgo}
                  </time>
                </Cell>
                <Cell>
                  <CancelOrder orderId={order.id} />
                </Cell>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      <Activity rows={portfolio.activity} showAccount={showAccount} />
    </section>
  );
}

// The line under a market's title: the side held, the outcome, the venue.
function Sub({ row, side, account }: { row: Listing; side: "yes" | "no"; account: string | null }) {
  return (
    <>
      <SidePill side={side} />
      {row.outcome && <span className="truncate">{row.outcome}</span>}
      <VenueBadge platform={row.platform} short />
      {account && <span className="truncate">{account}</span>}
    </>
  );
}

// Wins and losses from closing trades: sales, and markets that paid out.
function Record({ record }: { record: TrackRecord }) {
  const closed = record.wins + record.losses;
  return (
    <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Stat
        label="Win rate"
        hint="Sales and payouts"
        value={closed > 0 ? `${Math.round((record.wins / closed) * 100)}%` : "—"}
        sub={
          closed > 0 ? (
            <>
              <span className="text-bid">{record.wins} won</span> · <span className="text-ask">{record.losses} lost</span>
              <span aria-hidden className="mt-2 flex h-1 overflow-hidden rounded-full bg-ask/70">
                <span className="bg-bid" style={{ width: `${(record.wins / closed) * 100}%` }} />
              </span>
            </>
          ) : (
            "No closed trades yet"
          )
        }
      />
      <Stat
        label="Biggest win"
        value={record.best ? formatPnl(record.best.profit) : "—"}
        tone={record.best ? "text-bid" : ""}
        sub={record.best?.market ?? "No winning trades yet"}
      />
      <Stat
        label="Biggest loss"
        value={record.worst ? formatPnl(record.worst.profit) : "—"}
        tone={record.worst ? "text-ask" : ""}
        sub={record.worst?.market ?? "No losing trades yet"}
      />
      <Stat
        label="Trades"
        value={formatCount(record.trades)}
        sub={`${formatMoney(record.volume)} traded · ${formatMoney(record.fees)} fees`}
      />
    </dl>
  );
}

// Green for gains, red for losses, plain for anything that rounds to $0.00.
function tone(value: number | null) {
  if (value == null || Math.abs(value) < 0.005) return "";
  return value > 0 ? "text-bid" : "text-ask";
}

// "+12.5%", "−3%"
function formatPercent(value: number) {
  const percent = Math.round(value * 1000) / 10;
  if (percent === 0) return "0%";
  return `${percent > 0 ? "+" : "−"}${Math.abs(percent)}%`;
}

function Stat({
  label,
  value,
  tone = "",
  hint,
  sub,
}: {
  label: string;
  value: string;
  tone?: string;
  hint?: string;
  sub?: ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-md border border-line bg-paper px-4 py-3">
      <dt className="text-xs font-medium tracking-wide text-muted uppercase">
        {label}
        {hint && <span className="ml-2 font-normal tracking-normal normal-case">{hint}</span>}
      </dt>
      <dd className={`num mt-1 text-2xl font-semibold ${tone}`}>{value}</dd>
      {sub && (
        <dd className="mt-1 truncate text-xs text-muted" title={typeof sub === "string" ? sub : undefined}>
          {sub}
        </dd>
      )}
    </div>
  );
}

function Panel({ title, count, children }: { title: string; count: string; children: ReactNode }) {
  return (
    <section className="mt-6 rounded-md border border-line bg-paper" aria-label={title}>
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="font-semibold">{title}</h2>
        <span className="text-sm text-muted">{count}</span>
      </header>
      {children}
    </section>
  );
}

function Table({
  minWidth,
  headings,
  numeric,
  children,
}: {
  minWidth: string;
  headings: string[];
  numeric: number[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto px-4">
      <table className={`w-full ${minWidth} border-collapse text-left text-sm`}>
        <thead className="text-muted">
          <tr className="border-b border-line">
            {headings.map((heading, index) => (
              <th
                key={heading || "actions"}
                className={`py-2 pr-3 font-medium ${numeric.includes(index) ? "text-right" : ""}`}
              >
                {heading || <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Cell({
  children,
  numeric = false,
  muted = false,
  tone = "",
}: {
  children: ReactNode;
  numeric?: boolean;
  muted?: boolean;
  tone?: string;
}) {
  return (
    <td
      className={`py-3 pr-3 align-middle ${numeric ? "num text-right" : ""} ${muted ? "text-muted" : ""} ${tone}`}
    >
      {children}
    </td>
  );
}
