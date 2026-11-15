"use client";

import { ArrowLeft, ChevronDown, CircleCheck, CircleX, Clock, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { placeOrder } from "@/app/trading/actions";
import { anyPictured, OutcomeImage } from "@/components/market-image";
import { useOddsFormat } from "@/components/odds";
import { Select, type SelectOption } from "@/components/select";
import { formatCents, formatChance, formatCount, formatMoney, formatOdds, formatWhen, limitUnit } from "@/lib/markets/format";
import { chanceOf, resolutionOf } from "@/lib/markets/model";
import { VENUE_LABELS, type Contract, type ListedEvent, type Platform } from "@/lib/markets/types";
import type { OrderRequest, TradeResult } from "@/lib/trading/paper";
import type { TradingContext } from "@/lib/trading/portfolio";
import {
  fillPrice,
  isOnTick,
  reaches,
  round4,
  snapPrice,
  tradingFee,
  type Action,
  type Side,
} from "@/lib/trading/pricing";

const MAX_CONTRACTS = 100_000;
const QUICK_CONTRACTS = [10, 50, 100, 500];
const QUICK_DOLLARS = [10, 25, 100, 500];

const field =
  "w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const secondary = `w-full rounded-md border border-line px-4 py-2.5 text-sm text-ink hover:border-muted ${ring}`;
// A solid Yes or No button. White text clears 4.5:1 on both fills in both themes.
export const sideFill = { yes: "bg-bid-fill text-white", no: "bg-ask-fill text-white" } as const;

// How long a limit order waits.
const EXPIRIES: SelectOption<"gtc" | "ioc">[] = [
  { value: "gtc", label: "When canceled" },
  { value: "ioc", label: "Fill now or cancel" },
];

// What another part of the page asks the ticket to load: a book level, a
// Yes/No button on an outcome row, or Buy more / Sell on a position, which
// also sets how many contracts. `nonce` makes a repeat click count.
export type TicketPreset = { side: Side; action: Action; limit: number | null; quantity?: number; nonce: number };

export function OrderTicket({
  event,
  signedIn,
  trading,
  contractId,
  onContractChange,
  preset,
}: {
  event: ListedEvent;
  signedIn: boolean;
  trading: TradingContext | null;
  contractId: string;
  onContractChange: (contractId: string) => void;
  preset: TicketPreset | null;
}) {
  const router = useRouter();
  const tradable = event.contracts.filter((contract) => contract.open);
  // A preset present on first render (a link from a market card) sets the start.
  const [action, setAction] = useState<Action>(() => preset?.action ?? "buy");
  const [side, setSide] = useState<Side>(() => preset?.side ?? "yes");
  const [type, setType] = useState<"limit" | "market">("market");
  // Empty until edited: the limit then follows the live price.
  const [limitText, setLimitText] = useState("");
  const [quantityText, setQuantityText] = useState("10");
  // Size the order in contracts, or in dollars to spend (or receive, on a sell).
  const [sizing, setSizing] = useState<"contracts" | "dollars">("contracts");
  const [dollarsText, setDollarsText] = useState("25");
  const [timeInForce, setTimeInForce] = useState<"gtc" | "ioc">("gtc");
  const [thesis, setThesis] = useState("");
  const [review, setReview] = useState<OrderRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TradeResult | null>(null);
  const { format } = useOddsFormat();
  const odds = (price: number | null) => formatOdds(price, format);
  const unit = limitUnit(format);
  const expiresId = useId();

  const contract = tradable.find((item) => item.id === contractId) ?? tradable[0];

  useEffect(() => {
    if (!preset) return;
    setAction(preset.action);
    setSide(preset.side);
    setReview(null);
    setResult(null);
    if (preset.limit == null) {
      setType("market");
      setLimitText("");
    } else {
      setType("limit");
      setLimitText(String(round4(preset.limit * 100)));
    }
    if (preset.quantity != null) {
      setSizing("contracts");
      setQuantityText(String(preset.quantity));
    }
  }, [preset]);

  // Visitors can build an order to see what it costs. Placing it asks them to sign in.
  if (signedIn && !trading) {
    return (
      <Shell>
        <p className="text-sm text-muted">No paper account is available.</p>
      </Shell>
    );
  }
  // The outcome picked elsewhere on the page. A closed one shows how it
  // resolved, rather than the ticket quietly switching to an open one.
  const picked = event.contracts.find((item) => item.id === contractId) ?? event.contracts[0];
  if (!contract || !picked.open) {
    return (
      <Shell>
        <Closed
          event={event}
          contract={picked}
          onTrade={contract ? () => onContractChange(contract.id) : null}
        />
      </Shell>
    );
  }

  const typedLimit = limitText.trim() === "" ? null : round4(Number(limitText) / 100);
  const limit = type === "limit" ? (typedLimit ?? fillPrice(contract, action, side)) : null;
  const limitOk = type === "market" || (limit != null && Number.isFinite(limit) && isOnTick(contract.ticks, limit));
  // The price one contract trades at, which a dollar amount divides by.
  const each = limitOk ? estimate(contract, event.platform, action, side, limit, 1).price : null;
  const dollars = Number(dollarsText);
  const dollarsOk = dollarsText.trim() !== "" && Number.isFinite(dollars) && dollars > 0;
  const quantity =
    sizing === "contracts"
      ? Number(quantityText)
      : dollarsOk && each != null
        ? contractsFor(dollars, (count) => estimate(contract, event.platform, action, side, limit, count), action)
        : Number.NaN;
  const quantityOk = Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_CONTRACTS;
  const live = estimate(contract, event.platform, action, side, limit, quantityOk ? quantity : 0);
  const held = trading?.holdings.filter((holding) => holding.contractId === contract.id) ?? [];
  const heldSide = held.find((holding) => holding.side === side)?.quantity ?? 0;

  const problem =
    type === "limit" && (limit == null || !Number.isFinite(limit))
      ? `Enter a limit price in ${unit === "percent" ? "percent" : "cents"}, like 56.`
      : type === "limit" && !isOnTick(contract.ticks, limit!)
        ? `${formatOdds(limit, unit)} is between this market's price steps. Try ${formatOdds(snapPrice(contract.ticks, limit!), unit)}.`
        : each == null
          ? `Nobody is ${action === "buy" ? "selling" : "buying"} ${side.toUpperCase()} right now.`
          : sizing === "dollars" && !dollarsOk
            ? "Enter a dollar amount, like 25."
            : sizing === "dollars" && !quantityOk
              ? quantity > MAX_CONTRACTS
                ? `That is more than ${formatCount(MAX_CONTRACTS)} contracts.`
                : `${formatMoney(dollars)} is less than one contract at ${odds(each)}.`
              : !quantityOk
                ? `Enter a whole number of contracts, up to ${formatCount(MAX_CONTRACTS)}.`
                : trading && action === "sell" && quantity > heldSide
                  ? `You hold ${formatCount(heldSide)} ${side.toUpperCase()} in this outcome.`
                  : trading && action === "buy" && live.gross! + live.fee > trading.account.available
                    ? `That costs more than your ${formatMoney(trading.account.available)} available.`
                    : null;

  function bump(delta: number) {
    if (sizing === "contracts") {
      const current = Number.isInteger(Number(quantityText)) ? Number(quantityText) : 0;
      setQuantityText(String(Math.min(MAX_CONTRACTS, Math.max(1, current + delta))));
    } else {
      const current = dollarsOk ? dollars : 0;
      setDollarsText(String(Math.max(1, Math.round(current + delta))));
    }
  }

  function startReview() {
    setResult(null);
    setReview({
      accountId: trading!.account.id,
      platform: event.platform,
      eventId: event.eventId,
      contractId: contract!.id,
      action,
      side,
      type,
      limitPrice: limit,
      quantity,
      timeInForce,
      thesis,
      // One id per submit: a double click can't place the order twice.
      clientOrderId: newOrderId(),
    });
  }

  async function submit(order: OrderRequest) {
    setBusy(true);
    const outcome = await placeOrder(order).catch(() => ({ error: "Could not reach the server. Try again." }));
    setBusy(false);
    setReview(null);
    setResult(outcome);
    if ("ok" in outcome) {
      setThesis("");
      setLimitText("");
      router.refresh();
    }
  }

  if (review) {
    // Estimated from the frozen order, at the live price.
    const reviewed = event.contracts.find((item) => item.id === review.contractId) ?? contract;
    const quote = estimate(reviewed, event.platform, review.action, review.side, review.limitPrice, review.quantity);
    return (
      <Shell>
        <p className="text-xs font-medium tracking-wide text-muted uppercase">Review order</p>
        <p className="mt-2 text-xl font-semibold tracking-tight">
          {review.action === "buy" ? "Buy" : "Sell"} {formatCount(review.quantity)}{" "}
          <span className={review.side === "yes" ? "text-bid" : "text-ask"}>{review.side === "yes" ? "Yes" : "No"}</span>
        </p>
        <p className="mt-0.5 text-sm text-muted">{reviewed.label}</p>
        <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 border-t border-line pt-4 text-sm">
          <dt className="text-muted">Price</dt>
          <dd className="num text-right">
            {review.type === "market"
              ? `Market, about ${odds(quote.price)}`
              : `${odds(review.limitPrice)} limit, ${review.timeInForce === "gtc" ? "good till canceled" : "fill now or cancel"}`}
          </dd>
          <Totals action={review.action} gross={quote.gross} fee={quote.fee} quantity={review.quantity} side={review.side} />
        </dl>
        {review.thesis.trim() && (
          <p className="mt-4 border-l-2 border-line pl-3 text-sm text-muted italic">{review.thesis.trim()}</p>
        )}
        <div className="mt-5 grid gap-2">
          <button
            type="button"
            disabled={busy}
            className={`w-full rounded-md px-4 py-3 text-sm font-semibold disabled:opacity-50 ${sideFill[review.side]} ${ring}`}
            onClick={() => void submit(review)}
          >
            {busy ? "Placing order…" : "Place paper order"}
          </button>
          <button
            type="button"
            disabled={busy}
            className={`group flex items-center justify-center gap-2 ${secondary}`}
            onClick={() => setReview(null)}
          >
            <ArrowLeft
              aria-hidden
              className="size-4 shrink-0 transition-transform group-hover:-translate-x-0.5 motion-reduce:transition-none"
            />
            Back
          </button>
        </div>
      </Shell>
    );
  }

  const chance = chanceOf(contract);

  return (
    <Shell>
      <form
        className="grid grid-cols-[minmax(0,1fr)] gap-4"
        onSubmit={(formEvent) => {
          formEvent.preventDefault();
          if (!problem) startReview();
        }}
      >
        <div className="flex items-center gap-3">
          {anyPictured(event.contracts) && (
            <OutcomeImage picture={contract.image} label={contract.label} className="size-11 rounded-lg" />
          )}
          <div className="min-w-0 flex-1">
            {tradable.length > 1 ? (
              // Pulled left by its own padding: the name stays in line with
              // the text under it, and the hover color has room around it.
              <Select
                label="Outcome"
                value={contract.id}
                options={tradable.map((item) => ({ value: item.id, label: item.label }))}
                onChange={onContractChange}
                className={`-ml-2 w-[calc(100%+0.5rem)] rounded-md py-1 pr-1 pl-2 text-base font-semibold text-ink hover:bg-canvas ${ring}`}
              />
            ) : (
              <p className="truncate py-1 text-base font-semibold">{contract.label}</p>
            )}
            <p className="text-xs text-muted">
              <span className="num text-ink">{formatChance(chance)}</span> chance
              {trading && (
                <>
                  {" · "}
                  <span className="num text-ink">{formatMoney(trading.account.available)}</span> paper cash
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-end justify-between gap-3 border-b border-line">
          <div role="group" aria-label="Buy or sell" className="flex gap-5 text-sm">
            {(["buy", "sell"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={action === option}
                onClick={() => setAction(option)}
                className={`-mb-px border-b-2 pb-2 font-medium ${ring} ${
                  action === option ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {option === "buy" ? "Buy" : "Sell"}
              </button>
            ))}
          </div>
          <Segmented
            className="mb-1.5"
            label="Order type"
            value={type}
            onChange={setType}
            options={[
              ["market", "Market"],
              ["limit", "Limit"],
            ]}
          />
        </div>

        <div role="group" aria-label="Side" className="grid grid-cols-2 gap-2">
          {(["yes", "no"] as const).map((option) => {
            const on = side === option;
            const tint = option === "yes" ? "bg-bid/10 text-bid hover:bg-bid/15" : "bg-ask/10 text-ask hover:bg-ask/15";
            return (
              <button
                key={option}
                type="button"
                aria-pressed={on}
                onClick={() => setSide(option)}
                className={`flex h-11 items-center justify-between rounded-md px-3 text-sm font-semibold ${ring} ${
                  on ? sideFill[option] : tint
                }`}
              >
                {option === "yes" ? "Yes" : "No"}
                <span className="num">{odds(fillPrice(contract, action, option))}</span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="ticket-amount" className="text-sm text-muted">
              {sizing === "contracts" ? "Contracts" : action === "buy" ? "Amount to spend" : "Amount to receive"}
            </label>
            <Segmented
              label="Size in"
              value={sizing}
              onChange={setSizing}
              options={[
                ["contracts", "Shares"],
                ["dollars", "Dollars"],
              ]}
            />
          </div>
          <div className="flex h-11 items-center rounded-md border border-line bg-paper focus-within:border-accent">
            <Step label={sizing === "contracts" ? "One fewer" : "One dollar less"} onClick={() => bump(-1)}>
              <Minus aria-hidden className="size-4" />
            </Step>
            <div className="flex h-full min-w-0 flex-1 items-center justify-center">
              {sizing === "dollars" && <span className="num text-lg text-muted">$</span>}
              <input
                id="ticket-amount"
                inputMode={sizing === "contracts" ? "numeric" : "decimal"}
                size={1}
                value={sizing === "contracts" ? quantityText : dollarsText}
                onChange={(change) =>
                  sizing === "contracts"
                    ? setQuantityText(change.target.value.replace(/[^\d]/g, ""))
                    : setDollarsText(change.target.value.replace(/[^\d.]/g, ""))
                }
                className={`num h-full min-w-0 bg-transparent text-lg text-ink outline-none ${
                  sizing === "contracts" ? "w-full text-center" : "w-[7ch] text-left"
                }`}
              />
            </div>
            <Step label={sizing === "contracts" ? "One more" : "One dollar more"} onClick={() => bump(1)}>
              <Plus aria-hidden className="size-4" />
            </Step>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {(sizing === "contracts" ? QUICK_CONTRACTS : QUICK_DOLLARS).map((amount) => {
              const on = (sizing === "contracts" ? Number(quantityText) : dollars) === amount;
              return (
                <button
                  key={amount}
                  type="button"
                  onClick={() => (sizing === "contracts" ? setQuantityText : setDollarsText)(String(amount))}
                  className={`num min-w-0 rounded border py-1 text-xs ${ring} ${
                    on ? "border-ink text-ink" : "border-line text-muted hover:border-muted hover:text-ink"
                  }`}
                >
                  {sizing === "dollars" ? `$${amount}` : amount}
                </button>
              );
            })}
          </div>
          {sizing === "dollars" && quantityOk && each != null && (
            <p className="text-xs text-muted">
              <span className="num text-ink">{formatCount(quantity)}</span> contracts at about{" "}
              <span className="num">{odds(live.price)}</span>
            </p>
          )}
        </div>

        {type === "limit" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-sm">
              <span className="text-muted">Limit ({unit === "percent" ? "%" : "¢"})</span>
              <input
                inputMode="decimal"
                value={limitText === "" && limit != null ? String(round4(limit * 100)) : limitText}
                onChange={(change) => setLimitText(change.target.value)}
                onBlur={() => {
                  if (limit != null && Number.isFinite(limit)) {
                    setLimitText(String(round4(snapPrice(contract.ticks, limit) * 100)));
                  }
                }}
                className={`num ${field}`}
              />
            </label>
            <div className="grid gap-1 text-sm">
              <span id={expiresId} className="text-muted">
                Expires
              </span>
              {/* In the ticket's right column, so the list opens leftward from its edge. */}
              <Select
                labelledBy={expiresId}
                value={timeInForce}
                options={EXPIRIES}
                onChange={setTimeInForce}
                className={field}
                align="end"
              />
            </div>
          </div>
        )}

        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 border-t border-line pt-4 text-sm">
          <Totals action={action} gross={live.gross} fee={live.fee} quantity={quantityOk ? quantity : 0} side={side} />
        </dl>

        <details className="group text-sm">
          <summary className={`cursor-pointer list-none text-muted hover:text-ink ${ring} [&::-webkit-details-marker]:hidden`}>
            <span className="inline-flex items-center gap-1">
              <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
              {thesis.trim() ? "Edit thesis" : "Add a thesis"}
            </span>
          </summary>
          <textarea
            value={thesis}
            maxLength={1000}
            rows={3}
            placeholder="Why are you taking this? It goes in your trade journal."
            onChange={(change) => setThesis(change.target.value)}
            className={`${field} mt-2`}
          />
        </details>

        {problem && <p className="text-sm text-ask">{problem}</p>}
        {result && (
          <p role="status" className={`text-sm ${"error" in result ? "text-ask" : "text-bid"}`}>
            {"error" in result ? result.error : result.message}{" "}
            {"ok" in result && (
              <Link href="/portfolio" className={`text-ink underline underline-offset-4 ${ring}`}>
                View portfolio
              </Link>
            )}
          </p>
        )}
        {signedIn ? (
          <button
            type="submit"
            disabled={problem != null}
            className={`w-full rounded-md px-4 py-3 text-sm font-semibold disabled:opacity-40 ${sideFill[side]} ${ring}`}
          >
            {action === "buy" ? "Buy" : "Sell"} {side === "yes" ? "Yes" : "No"}
            {live.price != null && <span className="num font-normal opacity-90"> · {odds(live.price)}</span>}
          </button>
        ) : (
          <div className="grid gap-2 text-center">
            <Link
              href={`/login?next=${encodeURIComponent(event.href)}`}
              className={`pressable flex w-full justify-center rounded-md px-4 py-3 text-sm font-semibold ${sideFill[side]} ${ring}`}
            >
              Sign in to trade
            </Link>
            <p className="text-xs leading-relaxed text-muted">
              Get a <span className="text-ink">$10,000</span> paper balance to practice on live prices. Nothing real is
              at stake.
            </p>
          </div>
        )}
        {held.map((holding) => (
          <p key={holding.side} className="-mt-1 text-center text-xs text-muted">
            You hold <span className="num text-ink">{formatCount(holding.quantity)}</span> {holding.side.toUpperCase()} at{" "}
            <span className="num">{odds(holding.average)}</span> avg
          </p>
        ))}
      </form>
    </Shell>
  );
}

function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  className = "",
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: [T, string][];
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`${className} flex shrink-0 gap-0.5 rounded-md bg-canvas p-0.5 text-xs`}>
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={`rounded px-2 py-0.5 ${ring} ${
            value === option ? "bg-paper font-medium text-ink shadow-sm" : "text-muted hover:text-ink"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

// The most whole contracts a dollar amount covers: on a buy, cost plus fee
// stays within it; on a sell, the proceeds before fees do.
function contractsFor(
  dollars: number,
  quote: (count: number) => { price: number | null; gross: number | null; fee: number },
  action: Action,
) {
  const each = quote(1).price;
  if (each == null || each <= 0) return Number.NaN;
  let count = Math.floor(round4(dollars / each));
  if (count > MAX_CONTRACTS) return count;
  while (action === "buy" && count > 0) {
    const { gross, fee } = quote(count);
    if (gross != null && gross + fee <= dollars + 1e-9) break;
    count -= 1;
  }
  return count;
}

function Step({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`grid h-full w-10 shrink-0 place-items-center text-muted hover:text-ink ${ring}`}
    >
      {children}
    </button>
  );
}

// What an order would do at the live price: the price it trades at (now as a
// taker, or later at its limit), what that costs before the fee, and the fee.
function estimate(
  contract: Contract,
  platform: Platform,
  action: Action,
  side: Side,
  limit: number | null,
  quantity: number,
) {
  const now = fillPrice(contract, action, side);
  const fillsNow = limit == null ? now != null : reaches(action, now, limit);
  const price = fillsNow ? now : limit;
  if (price == null || !Number.isFinite(price)) return { price: null, gross: null, fee: 0 };
  return { price, gross: quantity * price, fee: tradingFee(platform, quantity, price, !fillsNow) };
}

function Totals({
  action,
  gross,
  fee,
  quantity,
  side,
}: {
  action: Action;
  gross: number | null;
  fee: number;
  quantity: number;
  side: Side;
}) {
  return action === "buy" ? (
    <>
      <dt className="text-muted">Cost</dt>
      <dd className="num text-right">{formatMoney(gross == null ? null : gross + fee)}</dd>
      <dt className="text-muted">Est. fee</dt>
      <dd className="num text-right">{formatMoney(fee)}</dd>
      <dt className="text-muted">Payout if {side === "yes" ? "Yes" : "No"}</dt>
      <dd className="num text-right">{formatMoney(quantity)}</dd>
      <dt className="font-medium text-ink">To win</dt>
      <dd className="num text-right text-base font-semibold text-bid">
        {formatMoney(gross == null ? null : Math.max(0, quantity - gross - fee))}
      </dd>
    </>
  ) : (
    <>
      <dt className="text-muted">You receive</dt>
      <dd className="num text-right">{formatMoney(gross == null ? null : gross - fee)}</dd>
      <dt className="text-muted">Est. fee</dt>
      <dd className="num text-right">{formatMoney(fee)}</dd>
    </>
  );
}

// A closed outcome: how it resolved and what each side paid, or that the
// venue has yet to settle it.
function Closed({
  event,
  contract,
  onTrade,
}: {
  event: ListedEvent;
  contract: Contract;
  onTrade: (() => void) | null;
}) {
  const resolution = resolutionOf(contract);
  const pictured = anyPictured(event.contracts);
  // In a pick-one event (a Kalshi game, an election), the outcome that won,
  // when it is not this one.
  const winners = event.contracts.filter((item) => item.settlement === 1 && !item.sideNames);
  const winner = winners.length === 1 && winners[0].id !== contract.id ? winners[0] : null;
  const [yesName, noName] = contract.sideNames
    ? [`${contract.sideNames[0]} (Yes)`, `${contract.sideNames[1]} (No)`]
    : ["Yes", "No"];
  // Yes and No keep their colors. A named side that won reads plainly.
  const tone = contract.sideNames || !resolution?.side ? "text-ink" : resolution.side === "yes" ? "text-bid" : "text-ask";
  const Icon = !resolution?.side ? null : contract.sideNames || resolution.side === "yes" ? CircleCheck : CircleX;

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3">
        {pictured && <OutcomeImage picture={contract.image} label={contract.label} className="size-11 rounded-lg" />}
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wide text-muted uppercase">
            {resolution ? "Resolved" : "Trading closed"}
            {resolution && contract.settledAt && (
              <span className="num tracking-normal normal-case"> · {formatWhen(contract.settledAt)} ET</span>
            )}
          </p>
          <p className="truncate text-base font-semibold">{contract.label}</p>
        </div>
      </div>

      {resolution ? (
        <div className="border-t border-line pt-4">
          <p className={`flex items-center gap-2 text-2xl font-semibold tracking-tight ${tone}`}>
            {Icon && <Icon aria-hidden className="size-6 shrink-0" strokeWidth={2.25} />}
            <span className="truncate">{resolution.name ?? `Settled at ${formatCents(resolution.payout)}`}</span>
          </p>
          <p className="mt-1.5 text-sm text-muted">
            Each {yesName} contract paid <span className="num text-ink">{formatMoney(resolution.payout)}</span>, and each{" "}
            {noName} paid <span className="num text-ink">{formatMoney(1 - resolution.payout)}</span>.
          </p>
        </div>
      ) : (
        <p className="flex gap-2 border-t border-line pt-4 text-sm text-muted">
          <Clock aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            Waiting for {VENUE_LABELS[event.platform]} to confirm the result
            {event.settleTime ? <>, expected by <span className="text-ink">{formatWhen(event.settleTime)} ET</span></> : ""}.
          </span>
        </p>
      )}

      {winner && (
        <p className="flex min-w-0 items-center gap-2 text-sm">
          <span className="text-muted">Winner</span>
          {pictured && <OutcomeImage picture={winner.image} label={winner.label} className="size-5 rounded" />}
          <span className="truncate font-medium text-ink">{winner.label}</span>
        </p>
      )}

      {onTrade && (
        <button type="button" onClick={onTrade} className={secondary}>
          Trade an open outcome
        </button>
      )}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <aside aria-label="Order ticket" className="rounded-xl border border-line bg-paper p-5 shadow-sm">
      {children}
    </aside>
  );
}

// A random UUID. crypto.randomUUID only exists on https and localhost.
function newOrderId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
