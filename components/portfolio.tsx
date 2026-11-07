"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { cancelOrder, closePosition } from "@/app/trading/actions";
import { formatStamp } from "@/lib/markets/format";
import type { JournalRow } from "@/lib/trading/portfolio";
import type { TradeResult } from "@/lib/trading/paper";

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

const FILTERS = [
  ["all", "All"],
  ["filled", "Filled"],
  ["open", "Open"],
  ["canceled", "Canceled"],
  ["settled", "Settled"],
] as const;

export function Journal({ rows }: { rows: JournalRow[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const shown = rows.filter((row) => filter === "all" || row.group === filter);

  return (
    <section className="mt-6 rounded-md border border-line bg-paper" aria-labelledby="journal-title">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 id="journal-title" className="font-semibold">
          Order history &amp; trade journal
        </h2>
        <label className="flex items-center gap-2 text-sm text-muted">
          Show
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value as typeof filter)}
            className="rounded-md border border-line bg-paper px-2 py-1 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {FILTERS.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
      </header>
      {shown.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">{rows.length === 0 ? "No trades yet." : "Nothing here."}</p>
      ) : (
        <div className="overflow-x-auto px-4">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-medium">Date</th>
                <th className="py-2 pr-3 font-medium">Market</th>
                <th className="py-2 pr-3 font-medium">Order</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">Thesis</th>
                <th className="py-2">
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <JournalEntry key={row.id} row={row} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function JournalEntry({ row }: { row: JournalRow }) {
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

  return (
    <tr className="border-b border-line align-top">
      <td className="num py-2.5 pr-3 whitespace-nowrap text-muted">{formatStamp(row.at)}</td>
      <td className="py-2.5 pr-3">
        <Link
          href={row.href}
          className="rounded-sm text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {row.market}
        </Link>
      </td>
      <td className="num py-2.5 pr-3 whitespace-nowrap">{row.order}</td>
      <td className="py-2.5 pr-3">
        {row.status}
        {row.note && <p className="text-xs text-muted">{row.note}</p>}
      </td>
      <td className="py-2.5 pr-3">
        {draft == null ? (
          <span className={thesis ? "" : "text-muted"}>{thesis ? `“${thesis}”` : "—"}</span>
        ) : (
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <label className="sr-only" htmlFor={`thesis-${row.id}`}>
              Thesis
            </label>
            <textarea
              id={`thesis-${row.id}`}
              value={draft}
              maxLength={1000}
              rows={3}
              autoFocus
              onChange={(event) => setDraft(event.target.value)}
              className="w-full min-w-64 rounded-md border border-line bg-paper px-2 py-1.5 text-sm text-ink outline-none focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
        )}
      </td>
      <td className="py-2.5 text-right">
        {row.editable && draft == null && (
          <button type="button" className={plainButton} onClick={() => setDraft(thesis ?? "")}>
            Edit<span className="sr-only"> thesis for {row.market}</span>
          </button>
        )}
      </td>
    </tr>
  );
}
