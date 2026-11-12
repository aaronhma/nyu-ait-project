"use client";

import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition, type ReactNode } from "react";
import { showWatchlist } from "@/app/dashboard/actions";
import { cancelOrder } from "@/app/trading/actions";
import { useAlerts, useLevel } from "@/components/alerts-provider";
import { useOdds, useOddsFormat } from "@/components/odds";
import { SidePill } from "@/components/side-pill";
import { VenueBadge } from "@/components/venue-badge";
import { CONDITION_TEXT, type AlertBook } from "@/lib/alerts/model";
import { formatClock, formatCount, formatMove, formatPnl } from "@/lib/markets/format";
import type { OpenOrderRow, PositionRow } from "@/lib/trading/portfolio";
import type { WatchlistRow, WatchlistSummary } from "@/lib/watchlists/store";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const inlineLink = `rounded-sm text-ink underline-offset-4 hover:underline ${ring}`;
// Cells add their own right padding, so the last column can sit on the panel's edge.
const th = "py-2 font-medium";
const td = "py-2.5 align-middle";
const table = "w-full table-fixed border-collapse text-left text-sm";
const row = "border-b border-line last:border-b-0";
const empty = "px-4 py-6 text-sm text-muted";

const SHOWN_ALERTS = 6;

// One panel of the dashboard: a heading, what sits to its right, and a table
// or list. It is a container, so its table drops columns by the panel's own
// width. The same panel is narrow beside another on a laptop, and on a phone.
function Panel({ labelledBy, header, children }: { labelledBy: string; header: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={labelledBy} className="@container min-w-0 rounded-md border border-line bg-paper">
      <header className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 py-2">{header}</header>
      {children}
    </section>
  );
}

function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={`group inline-flex shrink-0 items-center gap-1 rounded-sm text-sm font-medium text-accent hover:underline ${ring}`}
    >
      {children}
      <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

// A row's market: its title, linked, over a line of detail. The link covers
// the whole cell, so a click anywhere on the market opens it.
function MarketCell({
  href,
  title,
  detailClassName = "",
  children,
}: {
  href: string;
  title: string;
  detailClassName?: string;
  children?: ReactNode;
}) {
  return (
    <td className={`relative pr-3 ${td}`}>
      <Link
        href={href}
        prefetch={false}
        title={title}
        className={`block truncate font-medium text-ink after:absolute after:inset-0 hover:underline ${ring}`}
      >
        {title}
      </Link>
      {children && <p className={`truncate text-xs text-muted ${detailClassName}`}>{children}</p>}
    </td>
  );
}

function joined(parts: (string | null | false | undefined)[]) {
  return parts.filter(Boolean).join(" · ");
}

// Green for a gain, red for a loss, muted for nothing either way.
function tone(value: number | null, flat: number) {
  if (value == null || Math.abs(value) < flat) return "text-muted";
  return value > 0 ? "text-bid" : "text-ask";
}

// One of the user's watchlists, with live prices. Choosing another is
// remembered for the next visit.
export function WatchlistPanel({
  lists,
  active,
  rows,
  fetchedAt,
}: {
  lists: WatchlistSummary[];
  active: WatchlistSummary | null;
  rows: WatchlistRow[];
  fetchedAt: string;
}) {
  const odds = useOdds();
  const { format } = useOddsFormat();
  const [pending, startTransition] = useTransition();
  // The chosen list's name shows at once. Its rows follow from the server.
  const [shownId, showId] = useOptimistic(active?.id ?? "");

  function choose(id: string) {
    startTransition(async () => {
      showId(id);
      // If saving fails, the panel goes back to the list it was showing.
      await showWatchlist(id).catch(() => {});
    });
  }

  return (
    <Panel
      labelledBy="dashboard-watchlist"
      header={
        <>
          <div className="flex min-w-0 items-center gap-1">
            <h2 id="dashboard-watchlist" className="min-w-0 truncate font-semibold">
              {!active ? "Watchlist" : lists.length > 1 ? "Watchlist:" : `Watchlist: ${active.name}`}
            </h2>
            {active && lists.length > 1 && (
              <label className="relative min-w-0">
                <span className="sr-only">Watchlist to show</span>
                <select
                  value={shownId}
                  onChange={(change) => choose(change.target.value)}
                  className={`w-full cursor-pointer appearance-none truncate rounded-md bg-transparent py-1 pr-7 pl-1.5 font-semibold text-ink hover:bg-canvas ${ring}`}
                >
                  {lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.name}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-1.5 size-4 -translate-y-1/2 text-muted" />
              </label>
            )}
          </div>
          <p className="flex shrink-0 items-center gap-2 text-xs text-muted">
            <span aria-hidden className="size-1.5 rounded-full bg-bid motion-safe:animate-pulse" />
            Live
            <span aria-hidden className="text-line">
              |
            </span>
            <span className="num">{formatClock(fetchedAt)}</span>
          </p>
        </>
      }
    >
      {!active ? (
        <p className={empty}>
          Follow markets from Kalshi and Polymarket US here.{" "}
          <Link href="/watchlists" className={inlineLink}>
            Create a watchlist
          </Link>{" "}
          to get started.
        </p>
      ) : rows.length === 0 ? (
        <p className={empty}>
          Nothing on this watchlist yet.{" "}
          <Link href={`/watchlists/${active.slug}`} className={inlineLink}>
            Add a market
          </Link>{" "}
          to follow its price here.
        </p>
      ) : (
        <div aria-busy={pending} className={`px-4 transition-opacity ${pending ? "opacity-50" : ""}`}>
          <table className={table}>
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className={`hidden w-24 pr-3 @md:table-cell ${th}`}>Venue</th>
                <th className={`pr-3 ${th}`}>Market</th>
                <th className={`hidden w-16 pr-3 text-right @lg:table-cell ${th}`}>Bid</th>
                <th className={`hidden w-16 pr-3 text-right @lg:table-cell ${th}`}>Ask</th>
                <th className={`w-16 pr-3 text-right ${th}`}>Last</th>
                <th className={`w-12 text-right ${th}`}>24h</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.marketId} className={row}>
                  <td className={`hidden pr-3 @md:table-cell ${td}`}>
                    <VenueBadge platform={item.platform} short />
                  </td>
                  <MarketCell
                    href={`${item.href}?${new URLSearchParams({ outcome: item.contractId })}`}
                    title={item.title}
                  >
                    {joined([item.outcome, !item.open && "Closed"])}
                  </MarketCell>
                  <td className={`num hidden pr-3 text-right text-bid @lg:table-cell ${td}`}>{odds(item.yesBid)}</td>
                  <td className={`num hidden pr-3 text-right text-ask @lg:table-cell ${td}`}>{odds(item.yesAsk)}</td>
                  <td className={`num pr-3 text-right ${td}`}>{odds(item.last)}</td>
                  <td className={`num text-right ${td} ${tone(item.change, 0.0005)}`}>{formatMove(item.change, format)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

// Limit orders still waiting, across every account. The ✕ cancels one.
export function OpenOrdersPanel({ rows, showAccount }: { rows: OpenOrderRow[]; showAccount: boolean }) {
  const router = useRouter();
  const odds = useOdds();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function cancel(id: string) {
    setBusy(id);
    setError(null);
    const result = await cancelOrder(id).catch(() => ({ error: "Could not reach the server. Try again." }));
    setBusy(null);
    if ("error" in result) setError(result.error);
    // Either way the list is out of date: the order is canceled, or was already gone.
    router.refresh();
  }

  return (
    <Panel
      labelledBy="dashboard-orders"
      header={
        <>
          <h2 id="dashboard-orders" className="font-semibold">
            Open orders
          </h2>
          <span className="num text-sm text-muted">{rows.length}</span>
        </>
      }
    >
      {rows.length === 0 ? (
        <p className={empty}>No resting orders. Limit orders wait here until the market reaches your price.</p>
      ) : (
        <div className="px-4">
          <table className={table}>
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className={`pr-3 ${th}`}>Market</th>
                <th className={`hidden w-32 pr-3 @sm:table-cell ${th}`}>Order</th>
                <th className={`w-12 pr-3 text-right ${th}`}>Left</th>
                <th className={`w-7 ${th}`}>
                  <span className="sr-only">Cancel</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((order) => {
                const what = `${order.action === "sell" ? "Sell" : "Buy"} ${order.side.toUpperCase()} @ ${odds(order.price)}`;
                const rest = joined([order.outcome, showAccount && order.account]);
                return (
                  <tr key={order.id} className={row}>
                    {/* A narrow panel has no Order column, so the order moves under the title. */}
                    <MarketCell href={order.href} title={order.title} detailClassName={rest ? "" : "@sm:hidden"}>
                      <span className="@sm:hidden">
                        {what}
                        {rest && " · "}
                      </span>
                      {rest}
                    </MarketCell>
                    <td className={`hidden truncate pr-3 @sm:table-cell ${td}`}>{what}</td>
                    <td className={`num pr-3 text-right ${td}`}>{formatCount(order.remaining)}</td>
                    <td className={`text-right ${td}`}>
                      <button
                        type="button"
                        disabled={busy != null}
                        onClick={() => void cancel(order.id)}
                        title="Cancel order"
                        className={`inline-grid size-7 place-items-center rounded-md border border-ask text-ask disabled:opacity-50 ${ring}`}
                      >
                        <X aria-hidden className="size-4" />
                        <span className="sr-only">
                          Cancel {what} on {order.title}
                        </span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {error && (
        <p role="alert" className="px-4 pb-3 text-sm text-ask">
          {error}
        </p>
      )}
    </Panel>
  );
}

// The largest holdings, at live prices. `total` counts the ones not shown too.
export function PositionsPanel({
  rows,
  total,
  showAccount,
}: {
  rows: PositionRow[];
  total: number;
  showAccount: boolean;
}) {
  const odds = useOdds();

  return (
    <Panel
      labelledBy="dashboard-positions"
      header={
        <>
          <h2 id="dashboard-positions" className="font-semibold">
            Positions
          </h2>
          <PanelLink href="/portfolio">View portfolio</PanelLink>
        </>
      }
    >
      {rows.length === 0 ? (
        <p className={empty}>
          No open positions.{" "}
          <Link href="/markets" className={inlineLink}>
            Find a market
          </Link>{" "}
          and buy YES or NO from its order ticket.
        </p>
      ) : (
        <div className="px-4">
          <table className={table}>
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className={`hidden w-24 pr-3 @md:table-cell ${th}`}>Venue</th>
                <th className={`pr-3 ${th}`}>Market</th>
                {showAccount && <th className={`hidden w-28 pr-3 @2xl:table-cell ${th}`}>Account</th>}
                <th className={`hidden w-14 pr-3 @md:table-cell ${th}`}>Side</th>
                <th className={`hidden w-16 pr-3 text-right @md:table-cell ${th}`}>Qty</th>
                <th className={`hidden w-16 pr-3 text-right @lg:table-cell ${th}`}>Avg</th>
                <th className={`hidden w-16 pr-3 text-right @xl:table-cell ${th}`}>Now</th>
                <th className={`w-24 text-right ${th}`}>P&amp;L</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((position) => (
                <tr key={position.key} className={row}>
                  <td className={`hidden pr-3 @md:table-cell ${td}`}>
                    <VenueBadge platform={position.platform} short />
                  </td>
                  {/* A narrow panel has no Side or Qty column, so they move under the title. */}
                  <MarketCell
                    href={position.href}
                    title={position.title}
                    detailClassName={position.outcome ? "" : "@md:hidden"}
                  >
                    <span className="@md:hidden">
                      {formatCount(position.quantity)} {position.side.toUpperCase()}
                      {position.outcome && " · "}
                    </span>
                    {position.outcome}
                  </MarketCell>
                  {showAccount && (
                    <td className={`hidden truncate pr-3 text-muted @2xl:table-cell ${td}`}>{position.account}</td>
                  )}
                  <td className={`hidden pr-3 @md:table-cell ${td}`}>
                    <SidePill side={position.side} />
                  </td>
                  <td className={`num hidden pr-3 text-right @md:table-cell ${td}`}>{formatCount(position.quantity)}</td>
                  <td className={`num hidden pr-3 text-right @lg:table-cell ${td}`}>{odds(position.average)}</td>
                  <td className={`num hidden pr-3 text-right @xl:table-cell ${td}`}>{odds(position.mark)}</td>
                  <td className={`num text-right ${td} ${tone(position.pnl, 0.005)}`}>{formatPnl(position.pnl)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > rows.length && (
        <p className="border-t border-line px-4 py-2.5 text-sm text-muted">
          The {rows.length} largest of {total}.{" "}
          <Link href="/portfolio" className={inlineLink}>
            See them all
          </Link>
        </p>
      )}
    </Panel>
  );
}

// Alerts that went off, then the ones still waiting. Expired ones stay on the
// alerts page.
export function AlertsPanel({ initial }: { initial: AlertBook }) {
  const { rows } = useAlerts(initial);
  const level = useLevel();
  const listed = [
    ...rows.filter((alert) => alert.status === "triggered"),
    ...rows.filter((alert) => alert.status === "active"),
  ];
  const shown = listed.slice(0, SHOWN_ALERTS);

  return (
    <Panel
      labelledBy="dashboard-alerts"
      header={
        <>
          <h2 id="dashboard-alerts" className="font-semibold">
            Alerts
          </h2>
          <PanelLink href="/alerts">Manage</PanelLink>
        </>
      }
    >
      {shown.length === 0 ? (
        <p className={empty}>
          No alerts waiting.{" "}
          <Link href="/alerts" className={inlineLink}>
            Set one
          </Link>{" "}
          to hear when a market crosses your price.
        </p>
      ) : (
        <ul className="grid gap-2 p-4">
          {shown.map((alert) => {
            const triggered = alert.status === "triggered";
            const Arrow = alert.condition === "above" ? ArrowUp : ArrowDown;
            return (
              <li
                key={alert.id}
                className={`relative flex items-center gap-3 rounded-md border px-3 py-2.5 ${
                  triggered ? "border-notice/50 bg-notice-paper" : "border-line"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5">
                    {triggered && <Arrow aria-hidden className="size-3.5 shrink-0 text-notice" strokeWidth={2.5} />}
                    <Link
                      href={alert.href}
                      prefetch={false}
                      title={alert.title}
                      className={`min-w-0 truncate font-medium text-ink after:absolute after:inset-0 after:rounded-md hover:underline ${ring}`}
                    >
                      {alert.title}
                    </Link>
                  </p>
                  <p className="truncate text-sm text-muted">
                    {alert.outcome && `${alert.outcome} · `}
                    {CONDITION_TEXT[alert.condition][triggered ? "did" : "will"]}{" "}
                    <span className="num text-ink">{level(alert.price)}</span>
                    {triggered && alert.ago && ` · ${alert.ago}`}
                  </p>
                </div>
                <p className="shrink-0 text-right">
                  <span className="num block text-ink">{level(alert.now)}</span>
                  <span className="block text-xs text-muted">now</span>
                </p>
              </li>
            );
          })}
        </ul>
      )}
      {listed.length > shown.length && (
        <p className="border-t border-line px-4 py-2.5 text-sm text-muted">
          <Link href="/alerts" className={inlineLink}>
            {listed.length - shown.length} more
          </Link>
        </p>
      )}
    </Panel>
  );
}
