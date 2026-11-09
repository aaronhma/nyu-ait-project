"use client";

import { PencilLine } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { cancelOrder, closePosition } from "@/app/trading/actions";
import { EventImage } from "@/components/market-image";
import { useOdds } from "@/components/odds";
import { Receipt, type ReceiptRow } from "@/components/receipt";
import { formatCount, formatMoney, formatPnl, formatReturn, formatStamp } from "@/lib/markets/format";
import type { ActivityRow, Listing, OpenOrderRow, PositionRow } from "@/lib/trading/portfolio";
import type { TradeResult } from "@/lib/trading/paper";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

// The two variants share no color classes, so neither depends on stylesheet order.
const button =
  "rounded-md border px-3 py-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";
const plainButton = `${button} border-line text-ink hover:border-accent`;
const redButton = `${button} border-ask text-ask`;

// Re-renders the page with fresh prices, which also fills resting orders the
// market has reached.
export function AutoRefresh({ every }: { every: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) router.refresh();
    }, every);
    return () => window.clearInterval(id);
  }, [router, every]);
  return null;
}

function useTrade() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(task: () => Promise<TradeResult>) {
    setBusy(true);
    setError(null);
    const result = await task().catch(() => ({ error: "Could not reach the server. Try again." }));
    setBusy(false);
    if ("error" in result) setError(result.error);
    else router.refresh();
  }
  return { busy, error, run };
}

// A market sell can't be undone, so Close asks once more.
export function ClosePosition({
  accountId,
  marketId,
  side,
  quantity,
}: {
  accountId: string;
  marketId: string;
  side: "yes" | "no";
  quantity: string;
}) {
  const { busy, error, run } = useTrade();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col items-end gap-1">
      {confirming ? (
        <span className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            className={redButton}
            onClick={() => void run(() => closePosition({ accountId, marketId, side }))}
          >
            {busy ? "Selling" : `Sell ${quantity}`}
          </button>
          <button type="button" className={plainButton} onClick={() => setConfirming(false)}>
            Keep
          </button>
        </span>
      ) : (
        <button type="button" className={plainButton} onClick={() => setConfirming(true)}>
          Close
        </button>
      )}
      {error && (
        <p role="alert" className="max-w-56 text-right text-xs text-ask">
          {error}
        </p>
      )}
    </div>
  );
}

export function CancelOrder({ orderId }: { orderId: string }) {
  const { busy, error, run } = useTrade();
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={busy}
        className={redButton}
        onClick={() => void run(() => cancelOrder(orderId))}
      >
        {busy ? "Canceling" : "Cancel"}
      </button>
      {error && (
        <p role="alert" className="max-w-56 text-right text-xs text-ask">
          {error}
        </p>
      )}
    </div>
  );
}

// A panel of the portfolio: its heading, a line on what it holds, and what
// sits to the right (a count, or filters).
function FeedSection({
  id,
  title,
  subtitle,
  aside,
  children,
}: {
  id: string;
  title: string;
  subtitle: string;
  aside: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-6 rounded-md border border-line bg-paper" aria-labelledby={id}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h2 id={id} className="font-semibold">
            {title}
          </h2>
          <p className="text-xs text-muted">{subtitle}</p>
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

// One row of a panel: picture, title, a line of detail, the thesis, and
// `children` on the right. The whole row opens its receipt: a button lies
// over the row and under its own controls (the thesis, Close, Cancel), which
// stay clickable. Controls in `children` need `relative z-[2]`.
function FeedItem({
  row,
  sub,
  note = null,
  thesis,
  label,
  onOpen,
  children,
}: {
  row: Pick<Listing, "title" | "images" | "categoryKey">;
  sub: string;
  note?: string | null;
  // The order whose thesis the row shows, or null for none.
  thesis: { orderId: string; text: string | null } | null;
  // What the row's button says to screen readers.
  label: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <li className="group relative -mx-2 flex items-start gap-3 rounded-lg px-2 py-3.5 hover:bg-canvas/50 sm:items-center sm:gap-4">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className={`absolute inset-0 z-[1] rounded-lg ${ring}`}
      >
        <span className="sr-only">{label}. Show receipt</span>
      </button>
      <EventImage event={row} className="size-11 rounded-xl sm:size-12" />
      <div className="min-w-0 flex-1">
        <p title={row.title} className="truncate font-medium text-ink underline-offset-4 group-hover:underline">
          {row.title}
        </p>
        <p className="mt-0.5 truncate text-sm text-muted">{sub}</p>
        {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
        {thesis && (
          // Only as wide as its content, so the rest of the row still opens the receipt.
          <div className="relative z-[2] w-fit max-w-full">
            <Thesis key={thesis.orderId} orderId={thesis.orderId} initial={thesis.text} title={row.title} />
          </div>
        )}
      </div>
      {children}
    </li>
  );
}

function joined(parts: (string | null | false | undefined)[]) {
  return parts.filter(Boolean).join(" · ");
}

// What each account holds, at live prices. A row opens its "Your position"
// receipt, as of when it opened; Close sells the whole holding.
export function Positions({ rows, showAccount }: { rows: PositionRow[]; showAccount: boolean }) {
  const odds = useOdds();
  const [open, setOpen] = useState<{ key: string; at: string } | null>(null);
  const opened = open ? rows.find((row) => row.key === open.key) : undefined;

  return (
    <FeedSection
      id="positions-title"
      title="Positions"
      subtitle="What you hold now, at live prices."
      aside={<span className="text-sm text-muted">{rows.length} open</span>}
    >
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">
          No open positions.{" "}
          <Link href="/markets" className={`rounded-sm text-ink underline-offset-4 hover:underline ${ring}`}>
            Find a market
          </Link>{" "}
          and buy YES or NO from its order ticket.
        </p>
      ) : (
        <ul className="divide-y divide-line px-4">
          {rows.map((row) => (
            <FeedItem
              key={row.key}
              row={row}
              sub={joined([
                row.outcome,
                `${formatCount(row.quantity)} ${row.side.toUpperCase()}`,
                `${odds(row.average)} avg`,
                `${odds(row.mark)} now`,
                showAccount && row.account,
              ])}
              thesis={row.thesisOrderId ? { orderId: row.thesisOrderId, text: row.thesis } : null}
              label={joined([`${row.side.toUpperCase()} position`, row.title, row.outcome])}
              onOpen={() => setOpen({ key: row.key, at: new Date().toISOString() })}
            >
              <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center sm:gap-6">
                <div className="hidden w-28 text-right sm:block">
                  <span className="num block text-ink">{formatMoney(row.value)}</span>
                  <span className="num block text-xs text-muted">cost {formatMoney(row.cost)}</span>
                </div>
                <div className="text-right sm:w-28">
                  <span className={`num block font-medium ${row.pnl == null ? "text-muted" : tone(row.pnl)}`}>
                    {formatPnl(row.pnl)}
                  </span>
                  {row.pnl != null && row.cost > 0 && (
                    <span className={`num block text-xs ${tone(row.pnl)}`}>{formatReturn(row.pnl / row.cost)}</span>
                  )}
                </div>
                <div className="relative z-[2]">
                  <ClosePosition
                    accountId={row.accountId}
                    marketId={row.marketId}
                    side={row.side}
                    quantity={formatCount(row.quantity)}
                  />
                </div>
              </div>
            </FeedItem>
          ))}
        </ul>
      )}
      {opened && open && (
        <Receipt
          key={opened.key}
          row={positionReceipt(opened, open.at)}
          showAccount={showAccount}
          onClose={() => setOpen(null)}
        />
      )}
    </FeedSection>
  );
}

function positionReceipt(row: PositionRow, at: string): ReceiptRow {
  return {
    id: row.key,
    kind: "position",
    verb: "Holding",
    side: row.side,
    title: row.title,
    outcome: row.outcome,
    href: row.href,
    images: row.images,
    categoryKey: row.categoryKey,
    at,
    account: row.account,
    detail: "",
    note: null,
    action: null,
    quantity: row.quantity,
    price: row.average,
    cost: row.cost,
    fees: 0,
    amount: row.value,
    profit: row.pnl,
    mark: row.mark,
  };
}

// Limit orders still waiting, with their thesis. A row opens its receipt;
// Cancel takes the order down.
export function OpenOrders({ rows, showAccount }: { rows: OpenOrderRow[]; showAccount: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = openId ? rows.find((row) => row.id === openId) : undefined;

  return (
    <FeedSection
      id="orders-title"
      title="Open orders"
      subtitle="Limit orders wait here until the market reaches your price."
      aside={<span className="text-sm text-muted">{rows.length} resting</span>}
    >
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">No resting orders.</p>
      ) : (
        <ul className="divide-y divide-line px-4">
          {rows.map((row) => (
            <FeedItem
              key={row.id}
              row={row}
              sub={joined([row.outcome, row.detail, row.timeInForce, showAccount && row.account])}
              note={row.note}
              thesis={{ orderId: row.id, text: row.thesis }}
              label={joined([row.detail, row.title, row.outcome])}
              onOpen={() => setOpenId(row.id)}
            >
              <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center sm:gap-6">
                <div className="hidden w-24 text-right sm:block">
                  <span className="num block text-ink">{row.filled}</span>
                  <span className="block text-xs text-muted">filled</span>
                </div>
                <time
                  dateTime={row.at}
                  title={`${formatStamp(row.at)} ET`}
                  className="text-sm text-muted sm:w-20 sm:text-right"
                >
                  {row.ago}
                </time>
                <div className="relative z-[2]">
                  <CancelOrder orderId={row.id} />
                </div>
              </div>
            </FeedItem>
          ))}
        </ul>
      )}
      {opened && (
        <Receipt key={opened.id} row={opened} showAccount={showAccount} onClose={() => setOpenId(null)} />
      )}
    </FeedSection>
  );
}

// Under a cent either way counts as breaking even.
const won = (row: ActivityRow) => row.kind === "won" || (row.profit ?? 0) >= 0.005;
const lost = (row: ActivityRow) => row.kind === "lost" || (row.profit ?? 0) <= -0.005;

export const ACTIVITY_FILTERS = [
  { id: "all", label: "All", test: () => true },
  { id: "buys", label: "Buys", test: (row: ActivityRow) => row.kind === "bought" },
  { id: "sells", label: "Sells", test: (row: ActivityRow) => row.kind === "sold" },
  { id: "wins", label: "Wins", test: won },
  { id: "losses", label: "Losses", test: lost },
  { id: "unfilled", label: "Unfilled", test: (row: ActivityRow) => row.kind === "open" || row.kind === "unfilled" },
] as const;

const PAGE = 25;

// Every trade, payout and order, newest first, with the thesis notes that
// make up the trade journal.
export function Activity({ rows, showAccount }: { rows: ActivityRow[]; showAccount: boolean }) {
  const [filter, setFilter] = useState<(typeof ACTIVITY_FILTERS)[number]["id"]>("all");
  const [limit, setLimit] = useState(PAGE);
  // The row whose receipt is open. Looked up by id, so it stays current as the
  // page refreshes.
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = openId ? rows.find((row) => row.id === openId) : undefined;
  const test = ACTIVITY_FILTERS.find((item) => item.id === filter)!.test;
  const matching = rows.filter(test);
  const shown = matching.slice(0, limit);

  return (
    <FeedSection
      id="activity-title"
      title="Activity"
      subtitle="Trades, payouts and orders, with your thesis for each."
      aside={
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
          {ACTIVITY_FILTERS.map((item) => {
            const active = item.id === filter;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(item.id);
                  setLimit(PAGE);
                }}
                className={`rounded-full border px-2.5 py-0.5 text-sm ${ring} ${
                  active ? "border-ink bg-ink text-canvas" : "border-line text-ink hover:border-accent"
                }`}
              >
                {item.label}{" "}
                <span className={`num text-xs ${active ? "opacity-75" : "text-muted"}`}>
                  {rows.filter(item.test).length}
                </span>
              </button>
            );
          })}
        </div>
      }
    >
      {shown.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">
          {rows.length === 0 ? "No trades yet. Buy YES or NO from any market's order ticket." : "Nothing here yet."}
        </p>
      ) : (
        <ul className="divide-y divide-line px-4">
          {shown.map((row) => (
            <ActivityEntry key={row.id} row={row} showAccount={showAccount} onOpen={() => setOpenId(row.id)} />
          ))}
        </ul>
      )}
      {opened && (
        <Receipt key={opened.id} row={opened} showAccount={showAccount} onClose={() => setOpenId(null)} />
      )}
      {matching.length > shown.length && (
        <button
          type="button"
          onClick={() => setLimit(limit + PAGE)}
          className={`w-full border-t border-line py-3 text-sm font-medium text-muted hover:text-ink ${ring}`}
        >
          Show {Math.min(PAGE, matching.length - shown.length)} more
        </button>
      )}
    </FeedSection>
  );
}

function ActivityEntry({
  row,
  showAccount,
  onOpen,
}: {
  row: ActivityRow;
  showAccount: boolean;
  onOpen: () => void;
}) {
  const quiet = row.kind === "open" || row.kind === "unfilled";
  return (
    <FeedItem
      row={row}
      sub={joined([row.outcome, row.detail, showAccount && row.account])}
      note={row.note}
      thesis={row.editable ? { orderId: row.id, text: row.thesis } : null}
      label={`${row.verb}: ${row.title}`}
      onOpen={onOpen}
    >
      {/* Phones: the amount, then what happened and when. */}
      <div className="shrink-0 text-right sm:hidden">
        <Amount row={row} />
        <p className="mt-0.5 text-xs text-muted">
          {row.verb} · <time dateTime={row.at}>{row.ago}</time>
        </p>
      </div>
      <span className={`hidden w-20 shrink-0 text-right font-medium sm:block ${quiet ? "text-muted" : "text-ink"}`}>
        {row.verb}
      </span>
      <div className="hidden w-32 shrink-0 text-right sm:block">
        <Amount row={row} />
      </div>
      <time
        dateTime={row.at}
        title={`${formatStamp(row.at)} ET`}
        className="hidden w-20 shrink-0 text-right text-sm text-muted sm:block"
      >
        {row.ago}
      </time>
    </FeedItem>
  );
}

// Wins in green and losses in red, like the venues show them. A sale or a
// partial payout shows the cash it brought in, then its profit below.
export function Amount({ row }: { row: ActivityRow }) {
  const profit =
    row.profit != null && (row.kind === "sold" || row.kind === "won" || row.kind === "paid") ? (
      <span className={`num block text-xs ${tone(row.profit)}`}>
        {formatPnl(row.profit)} {row.profit >= 0 ? "profit" : "loss"}
      </span>
    ) : null;

  if (row.amount == null) return <span className="text-muted">—</span>;
  if (row.kind === "won") {
    return (
      <span className="num block font-medium text-bid">
        {formatPnl(row.amount)}
        {profit}
      </span>
    );
  }
  if (row.kind === "lost") return <span className="num block font-medium text-ask">{formatPnl(-row.amount)}</span>;
  return (
    <span className="num block text-ink">
      {formatMoney(row.amount)}
      {profit}
    </span>
  );
}

function tone(value: number) {
  if (Math.abs(value) < 0.005) return "text-muted";
  return value > 0 ? "text-bid" : "text-ask";
}

// The thesis note on an order, edited in place.
// `initial` is the order's thesis as the server last sent it.
export function Thesis({ orderId, initial, title }: { orderId: string; initial: string | null; title: string }) {
  // Shows a just-saved thesis until the next refresh brings it from the server.
  const [saved, setSaved] = useState<{ thesis: string | null } | null>(null);
  const thesis = saved ? saved.thesis : initial;
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ thesis: draft }),
    }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { thesis?: string | null; error?: string } | null;
    setBusy(false);
    if (!response?.ok || !body || body.error) {
      setError(body?.error ?? "Could not save. Try again.");
      return;
    }
    setSaved({ thesis: body.thesis ?? null });
    setDraft(null);
  }

  if (draft != null) {
    return (
      <form
        className="mt-2 grid max-w-xl gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label className="sr-only" htmlFor={`thesis-${orderId}`}>
          Thesis for {title}
        </label>
        <textarea
          id={`thesis-${orderId}`}
          value={draft}
          maxLength={1000}
          rows={3}
          autoFocus
          placeholder="Why did you take this trade?"
          onChange={(event) => setDraft(event.target.value)}
          className="w-full rounded-md border border-line bg-paper px-2 py-1.5 text-sm text-ink outline-none focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
        <span className="flex gap-2">
          <button type="submit" disabled={busy} className={plainButton}>
            {busy ? "Saving" : "Save"}
          </button>
          <button type="button" className={plainButton} onClick={() => setDraft(null)}>
            Cancel
          </button>
        </span>
        {error && (
          <p role="alert" className="text-xs text-ask">
            {error}
          </p>
        )}
      </form>
    );
  }

  const edit = (
    <button
      type="button"
      onClick={() => setDraft(thesis ?? "")}
      className={`inline-flex items-center gap-1 rounded-sm text-xs font-medium text-muted hover:text-ink ${ring}`}
    >
      <PencilLine aria-hidden className="size-3.5" />
      {thesis ? "Edit" : "Add thesis"}
      <span className="sr-only"> for {title}</span>
    </button>
  );
  if (thesis) {
    return (
      <p className="mt-1 max-w-2xl text-sm text-ink/85">
        <span className="italic">“{thesis}”</span> {edit}
      </p>
    );
  }
  // Out of the way until the row is hovered, on screens that can hover.
  return (
    <div className="mt-1 transition-opacity [@media(hover:hover)]:opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
      {edit}
    </div>
  );
}
