"use client";

import { PencilLine } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { cancelOrder, closePosition } from "@/app/trading/actions";
import { EventImage } from "@/components/market-image";
import { formatMoney, formatPnl, formatStamp } from "@/lib/markets/format";
import type { ActivityRow, Listing } from "@/lib/trading/portfolio";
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

// A market in a table: its picture, its title, and a line of `children` below.
export function MarketLabel({ row, children }: { row: Listing; children?: ReactNode }) {
  return (
    <div className="flex max-w-[26rem] min-w-0 items-center gap-3">
      <EventImage event={row} className="size-10 rounded-lg" />
      <div className="min-w-0">
        <Link
          href={row.href}
          title={row.title}
          className={`block truncate rounded-sm font-medium text-ink underline-offset-4 hover:underline ${ring}`}
        >
          {row.title}
        </Link>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted">{children}</div>
      </div>
    </div>
  );
}

export function SidePill({ side }: { side: "yes" | "no" }) {
  return (
    <span
      className={`shrink-0 rounded px-1.5 py-px text-[0.6875rem] leading-4 font-semibold tracking-wide uppercase ${
        side === "yes" ? "bg-bid/10 text-bid" : "bg-ask/10 text-ask"
      }`}
    >
      {side}
    </span>
  );
}

// Under a cent either way counts as breaking even.
const won = (row: ActivityRow) => row.kind === "won" || (row.profit ?? 0) >= 0.005;
const lost = (row: ActivityRow) => row.kind === "lost" || (row.profit ?? 0) <= -0.005;

const FILTERS = [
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
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [limit, setLimit] = useState(PAGE);
  const test = FILTERS.find((item) => item.id === filter)!.test;
  const matching = rows.filter(test);
  const shown = matching.slice(0, limit);

  return (
    <section className="mt-6 rounded-md border border-line bg-paper" aria-labelledby="activity-title">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h2 id="activity-title" className="font-semibold">
            Activity
          </h2>
          <p className="text-xs text-muted">Trades, payouts and orders, with your thesis for each.</p>
        </div>
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
          {FILTERS.map((item) => {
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
      </header>
      {shown.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">
          {rows.length === 0 ? "No trades yet. Buy YES or NO from any market's order ticket." : "Nothing here yet."}
        </p>
      ) : (
        <ul className="divide-y divide-line px-4">
          {shown.map((row) => (
            <ActivityEntry key={row.id} row={row} showAccount={showAccount} />
          ))}
        </ul>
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
    </section>
  );
}

function ActivityEntry({ row, showAccount }: { row: ActivityRow; showAccount: boolean }) {
  const quiet = row.kind === "open" || row.kind === "unfilled";
  return (
    <li className="group flex items-start gap-3 py-3.5 sm:items-center sm:gap-4">
      <EventImage event={row} className="size-11 rounded-xl sm:size-12" />
      <div className="min-w-0 flex-1">
        <Link
          href={row.href}
          title={row.title}
          className={`block truncate rounded-sm font-medium text-ink underline-offset-4 hover:underline ${ring}`}
        >
          {row.title}
        </Link>
        <p className="mt-0.5 truncate text-sm text-muted">
          {[row.outcome, row.detail, showAccount ? row.account : null].filter(Boolean).join(" · ")}
        </p>
        {row.note && <p className="mt-0.5 text-xs text-muted">{row.note}</p>}
        {row.editable && <Thesis row={row} />}
      </div>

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
    </li>
  );
}

// Wins in green and losses in red, like the venues show them. A sale or a
// partial payout shows the cash it brought in, then its profit below.
function Amount({ row }: { row: ActivityRow }) {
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
function Thesis({ row }: { row: ActivityRow }) {
  // Shows a just-saved thesis until the next refresh brings it from the server.
  const [saved, setSaved] = useState<{ thesis: string | null } | null>(null);
  const thesis = saved ? saved.thesis : row.thesis;
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/orders/${row.id}`, {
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
        <label className="sr-only" htmlFor={`thesis-${row.id}`}>
          Thesis for {row.title}
        </label>
        <textarea
          id={`thesis-${row.id}`}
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
      <span className="sr-only"> for {row.title}</span>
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
