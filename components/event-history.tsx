"use client";

import { useState } from "react";
import { ACTIVITY_FILTERS, Amount, CancelOrder, Thesis } from "@/components/portfolio";
import { HEADLINES, Receipt } from "@/components/receipt";
import { formatStamp } from "@/lib/markets/format";
import type { ListedEvent } from "@/lib/markets/types";
import type { HistoryRow } from "@/lib/trading/portfolio";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const FIRST_ROWS = 8;

type FilterId = (typeof ACTIVITY_FILTERS)[number]["id"];

// Every order, sale and payout the user has had in this event, newest first,
// as the portfolio's activity shows them. A row opens its receipt; a resting
// order can be canceled from here.
export function EventHistory({ event, rows }: { event: ListedEvent; rows: HistoryRow[] }) {
  const [filter, setFilter] = useState<FilterId>("all");
  const [all, setAll] = useState(false);
  // Looked up by id, so an open receipt stays current as the page refreshes.
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = openId ? rows.find((row) => row.id === openId) : undefined;

  // Only the filters something here matches. One that stops matching after a
  // refresh falls back to All.
  const filters = ACTIVITY_FILTERS.filter((item) => item.id === "all" || rows.some(item.test));
  const active = filters.find((item) => item.id === filter) ?? filters[0];
  const matching = rows.filter(active.test);
  const shown = all ? matching : matching.slice(0, FIRST_ROWS);
  // The outcome's live name. One-outcome events leave it out, as the page is about it.
  const labels = new Map(event.contracts.map((contract) => [contract.id, contract.label]));
  const outcomeOf = (row: HistoryRow) =>
    event.contracts.length > 1 ? (labels.get(row.contractId) ?? row.outcome) : null;
  // Which account a row is in only matters when there are several.
  const showAccount = new Set(rows.map((row) => row.account)).size > 1;

  return (
    <section aria-labelledby="history-heading">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="history-heading" className="text-lg font-semibold">
          History <span className="num text-sm font-normal text-muted">{rows.length}</span>
        </h2>
        {filters.length > 2 && (
          <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
            {filters.map((item) => {
              const on = item.id === active.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setFilter(item.id);
                    setAll(false);
                  }}
                  className={`rounded-full border px-2.5 py-0.5 text-sm ${ring} ${
                    on ? "border-ink bg-ink text-canvas" : "border-line text-ink hover:border-accent"
                  }`}
                >
                  {item.label}{" "}
                  <span className={`num text-xs ${on ? "opacity-75" : "text-muted"}`}>
                    {rows.filter(item.test).length}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      <ul className="mt-3 divide-y divide-line border-y border-line">
        {shown.map((row) => (
          <HistoryEntry
            key={row.id}
            row={row}
            outcome={outcomeOf(row)}
            title={event.title}
            showAccount={showAccount}
            onOpen={() => setOpenId(row.id)}
          />
        ))}
      </ul>
      {matching.length > FIRST_ROWS && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className={`w-full py-3 text-sm font-medium text-muted hover:text-ink ${ring}`}
        >
          {all ? "Show fewer" : `Show all ${matching.length}`}
        </button>
      )}

      {opened && (
        <Receipt
          key={opened.id}
          row={opened}
          showAccount={showAccount}
          eventLink={false}
          onClose={() => setOpenId(null)}
        />
      )}
    </section>
  );
}

// What happened, in which outcome and when, with the order's thesis. The whole
// row opens its receipt: a button lies over the row and under the thesis and
// Cancel, which stay clickable.
function HistoryEntry({
  row,
  outcome,
  title,
  showAccount,
  onOpen,
}: {
  row: HistoryRow;
  outcome: string | null;
  title: string;
  showAccount: boolean;
  onOpen: () => void;
}) {
  const [Icon] = HEADLINES[row.kind];
  const quiet = row.kind === "open" || row.kind === "unfilled";
  const tile =
    row.kind === "won" ? "bg-bid/10 text-bid" : row.kind === "lost" ? "bg-ask/10 text-ask" : "bg-paper text-muted";
  const sub = [outcome, row.detail, showAccount && row.account].filter(Boolean).join(" · ");

  return (
    <li className="group relative flex items-start gap-3 px-3 py-3.5 hover:bg-paper/60">
      <button type="button" aria-haspopup="dialog" onClick={onOpen} className={`absolute inset-0 z-[1] ${ring}`}>
        <span className="sr-only">
          {row.verb}: {sub}. Show receipt
        </span>
      </button>
      <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-lg ${tile}`}>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={`font-medium underline-offset-4 group-hover:underline ${quiet ? "text-muted" : "text-ink"}`}>
          {row.verb}
        </p>
        <p className="mt-0.5 truncate text-sm text-muted">{sub}</p>
        {row.note && <p className="mt-0.5 text-xs text-muted">{row.note}</p>}
        {row.editable && (
          // Only as wide as its content, so the rest of the row still opens the receipt.
          <div className="relative z-[2] w-fit max-w-full">
            <Thesis orderId={row.id} initial={row.thesis} title={outcome ?? title} />
          </div>
        )}
      </div>
      <div className="shrink-0 text-right">
        <Amount row={row} />
        <time
          dateTime={row.at}
          title={`${formatStamp(row.at)} ET`}
          className="mt-0.5 block text-xs text-muted"
        >
          {row.ago}
        </time>
        {row.kind === "open" && (
          <div className="relative z-[2] mt-2">
            <CancelOrder orderId={row.id} />
          </div>
        )}
      </div>
    </li>
  );
}
