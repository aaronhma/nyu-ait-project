import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Chip } from "@/components/chip";
import { AutoRefresh, CancelOrder, ClosePosition, Journal } from "@/components/portfolio";
import { getCurrentUser } from "@/lib/auth";
import { formatCount, formatMoney, formatOdds, formatPnl, formatStamp } from "@/lib/markets/format";
import { VENUE_LABELS, type Platform } from "@/lib/markets/types";
import { getOddsFormat } from "@/lib/odds";
import { hasSupabaseSecret } from "@/lib/supabase/env";
import { syncPaper } from "@/lib/trading/paper";
import { loadPortfolio } from "@/lib/trading/portfolio";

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
  const { summary, positions, openOrders } = portfolio;
  const tabs = [{ id: null, label: "All accounts" }, ...portfolio.accounts];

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
          note="After fees"
        />
      </dl>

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
            minWidth="min-w-[860px]"
            headings={["Venue", "Market", "Account", "Side", "Qty", "Avg", "Mark", "Value", "P&L", ""]}
            numeric={[4, 5, 6, 7, 8]}
          >
            {positions.map((position) => (
              <tr key={position.key} className="border-b border-line">
                <Cell>
                  <Venue platform={position.platform} />
                </Cell>
                <Cell>
                  <Link href={position.href} className={link}>
                    {position.market}
                  </Link>
                </Cell>
                <Cell muted>{position.account}</Cell>
                <Cell>{position.side.toUpperCase()}</Cell>
                <Cell numeric>{formatCount(position.quantity)}</Cell>
                <Cell numeric>{formatOdds(position.average, odds)}</Cell>
                <Cell numeric>{formatOdds(position.mark, odds)}</Cell>
                <Cell numeric>{formatMoney(position.value)}</Cell>
                <Cell numeric tone={tone(position.pnl)}>
                  {formatPnl(position.pnl)}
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
            minWidth="min-w-[820px]"
            headings={["Venue", "Market", "Account", "Order", "Filled", "TIF", "Placed", ""]}
            numeric={[4]}
          >
            {openOrders.map((order) => (
              <tr key={order.id} className="border-b border-line">
                <Cell>
                  <Venue platform={order.platform} />
                </Cell>
                <Cell>
                  <Link href={order.href} className={link}>
                    {order.market}
                  </Link>
                </Cell>
                <Cell muted>{order.account}</Cell>
                <Cell>{order.order}</Cell>
                <Cell numeric>{order.filled}</Cell>
                <Cell muted>{order.timeInForce}</Cell>
                <Cell muted>{formatStamp(order.placedAt)}</Cell>
                <Cell>
                  <CancelOrder orderId={order.id} />
                </Cell>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      <Journal rows={portfolio.journal} />
    </section>
  );
}

// Green for gains, red for losses, plain for anything that rounds to $0.00.
function tone(value: number | null) {
  if (value == null || Math.abs(value) < 0.005) return "";
  return value > 0 ? "text-bid" : "text-ask";
}

function Stat({ label, value, tone = "", note }: { label: string; value: string; tone?: string; note?: string }) {
  return (
    <div className="rounded-md border border-line bg-paper px-4 py-3">
      <dt className="text-xs font-medium tracking-wide text-muted uppercase">
        {label}
        {note && <span className="ml-2 font-normal tracking-normal normal-case">{note}</span>}
      </dt>
      <dd className={`num mt-1 text-2xl font-semibold ${tone}`}>{value}</dd>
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
      className={`py-2.5 pr-3 align-middle ${numeric ? "num text-right" : ""} ${muted ? "text-muted" : ""} ${tone}`}
    >
      {children}
    </td>
  );
}

function Venue({ platform }: { platform: Platform }) {
  return (
    <span className="rounded-full border border-line px-2 py-0.5 text-xs font-medium whitespace-nowrap text-muted uppercase">
      {VENUE_LABELS[platform]}
    </span>
  );
}
