"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { placeOrder } from "@/app/trading/actions";
import { useOddsFormat } from "@/components/odds";
import { formatCount, formatMoney, formatOdds, limitUnit } from "@/lib/markets/format";
import type { Contract, ListedEvent, Platform } from "@/lib/markets/types";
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

const field =
  "w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const primary =
  "w-full rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50";
const secondary =
  "w-full rounded-md border border-line px-4 py-2.5 text-sm text-ink hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function OrderTicket({
  event,
  signedIn,
  trading,
}: {
  event: ListedEvent;
  signedIn: boolean;
  trading: TradingContext | null;
}) {
  const router = useRouter();
  const tradable = event.contracts.filter((contract) => contract.open);
  const [contractId, setContractId] = useState(
    () => (tradable.find((contract) => contract.label === event.subtitle) ?? tradable[0])?.id ?? "",
  );
  const [action, setAction] = useState<Action>("buy");
  const [side, setSide] = useState<Side>("yes");
  const [type, setType] = useState<"limit" | "market">("limit");
  // Empty until edited: the limit then follows the live price.
  const [limitText, setLimitText] = useState("");
  const [quantityText, setQuantityText] = useState("10");
  const [timeInForce, setTimeInForce] = useState<"gtc" | "ioc">("gtc");
  const [thesis, setThesis] = useState("");
  const [review, setReview] = useState<OrderRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TradeResult | null>(null);
  const { format } = useOddsFormat();
  const odds = (price: number | null) => formatOdds(price, format);
  const unit = limitUnit(format);

  const contract = tradable.find((item) => item.id === contractId) ?? tradable[0];

  if (!signedIn || !trading) {
    return (
      <Shell>
        <p className="text-sm text-muted">
          {signedIn ? "No paper account is available." : "Paper trade this market with your $10,000 practice balance."}
        </p>
        {!signedIn && (
          <Link
            href={`/login?next=${encodeURIComponent(event.href)}`}
            className={`pressable ${primary} mt-4 inline-flex justify-center`}
          >
            Sign in to trade
          </Link>
        )}
      </Shell>
    );
  }
  if (!contract) {
    return (
      <Shell>
        <p className="text-sm text-muted">This market is closed for trading.</p>
      </Shell>
    );
  }

  const quantity = Number(quantityText);
  const quantityOk = Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_CONTRACTS;
  const typedLimit = limitText.trim() === "" ? null : round4(Number(limitText) / 100);
  const limit = type === "limit" ? (typedLimit ?? fillPrice(contract, action, side)) : null;
  const live = estimate(contract, event.platform, action, side, limit, quantityOk ? quantity : 0);
  const held = trading.holdings.filter((holding) => holding.contractId === contract.id);
  const heldSide = held.find((holding) => holding.side === side)?.quantity ?? 0;

  const problem = !quantityOk
    ? `Enter a whole number of contracts, up to ${formatCount(MAX_CONTRACTS)}.`
    : type === "limit" && (limit == null || !Number.isFinite(limit))
      ? `Enter a limit price in ${unit === "percent" ? "percent" : "cents"}, like 56.`
      : type === "limit" && !isOnTick(contract.ticks, limit!)
        ? `${formatOdds(limit, unit)} is between this market's price steps. Try ${formatOdds(snapPrice(contract.ticks, limit!), unit)}.`
        : live.price == null
          ? `Nobody is ${action === "buy" ? "selling" : "buying"} ${side.toUpperCase()} right now.`
          : action === "sell" && quantity > heldSide
            ? `You hold ${formatCount(heldSide)} ${side.toUpperCase()} in this outcome.`
            : action === "buy" && live.gross! + live.fee > trading.account.available
              ? `That costs more than your ${formatMoney(trading.account.available)} available.`
              : null;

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
        <p className="text-sm text-muted">Review your order</p>
        <p className="mt-1 text-lg font-semibold">
          {review.action === "buy" ? "Buy" : "Sell"} {formatCount(review.quantity)} {review.side.toUpperCase()}
        </p>
        <p className="text-sm">{reviewed.label}</p>
        <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">Price</dt>
          <dd className="num text-right">
            {review.type === "market"
              ? `Market, about ${odds(quote.price)}`
              : `${odds(review.limitPrice)} limit, ${review.timeInForce === "gtc" ? "good till canceled" : "fill now or cancel"}`}
          </dd>
          <Totals action={review.action} gross={quote.gross} fee={quote.fee} quantity={review.quantity} side={review.side} />
        </dl>
        {review.thesis.trim() && <p className="mt-3 text-sm text-muted">“{review.thesis.trim()}”</p>}
        <div className="mt-4 grid gap-2">
          <button type="button" disabled={busy} className={primary} onClick={() => void submit(review)}>
            {busy ? "Placing order" : "Place order"}
          </button>
          <button type="button" disabled={busy} className={secondary} onClick={() => setReview(null)}>
            Edit order
          </button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <form
        className="grid gap-4"
        onSubmit={(formEvent) => {
          formEvent.preventDefault();
          if (!problem) startReview();
        }}
      >
        <p className="text-sm text-muted">
          {trading.account.label} · <span className="num text-ink">{formatMoney(trading.account.available)}</span>{" "}
          available
        </p>
        {tradable.length > 1 && (
          <label className="grid gap-1 text-sm">
            <span className="text-muted">Outcome</span>
            <select value={contract.id} onChange={(change) => setContractId(change.target.value)} className={field}>
              {tradable.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <Toggle
          label="Buy or sell"
          value={action}
          onChange={setAction}
          options={[
            ["buy", "Buy"],
            ["sell", "Sell"],
          ]}
        />
        <Toggle
          label="Side"
          value={side}
          onChange={setSide}
          options={(["yes", "no"] as const).map((option) => [
            option,
            `${option === "yes" ? "Yes" : "No"} ${odds(fillPrice(contract, action, option))}`,
          ])}
        />
        <Toggle
          label="Order type"
          value={type}
          onChange={setType}
          options={[
            ["limit", "Limit"],
            ["market", "Market"],
          ]}
        />
        <div className="grid grid-cols-2 gap-3">
          {type === "limit" && (
            <label className="grid gap-1 text-sm">
              <span className="text-muted">Limit price ({unit === "percent" ? "%" : "¢"})</span>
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
          )}
          <label className="grid gap-1 text-sm">
            <span className="text-muted">Contracts</span>
            <input
              inputMode="numeric"
              value={quantityText}
              onChange={(change) => setQuantityText(change.target.value)}
              className={`num ${field}`}
            />
          </label>
        </div>
        {type === "limit" && (
          <label className="grid gap-1 text-sm">
            <span className="text-muted">Time in force</span>
            <select
              value={timeInForce}
              onChange={(change) => setTimeInForce(change.target.value as "gtc" | "ioc")}
              className={field}
            >
              <option value="gtc">Good till canceled</option>
              <option value="ioc">Fill now or cancel</option>
            </select>
          </label>
        )}
        <label className="grid gap-1 text-sm">
          <span className="text-muted">Thesis (trade journal)</span>
          <textarea
            value={thesis}
            maxLength={1000}
            rows={3}
            placeholder="Why are you taking this?"
            onChange={(change) => setThesis(change.target.value)}
            className={field}
          />
        </label>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <Totals action={action} gross={live.gross} fee={live.fee} quantity={quantityOk ? quantity : 0} side={side} />
        </dl>
        {problem && <p className="text-sm text-ask">{problem}</p>}
        {result && (
          <p role="status" className={`text-sm ${"error" in result ? "text-ask" : "text-bid"}`}>
            {"error" in result ? result.error : result.message}{" "}
            {"ok" in result && (
              <Link
                href="/portfolio"
                className="text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                View portfolio
              </Link>
            )}
          </p>
        )}
        <button type="submit" disabled={problem != null} className={primary}>
          Review order
        </button>
        {held.map((holding) => (
          <p key={holding.side} className="text-center text-sm text-muted">
            You hold {formatCount(holding.quantity)} {holding.side.toUpperCase()} @ {odds(holding.average)} (avg)
          </p>
        ))}
      </form>
    </Shell>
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
      <dt className="text-muted">Payout if {side.toUpperCase()}</dt>
      <dd className="num text-right">{formatMoney(quantity)}</dd>
      <dt className="text-muted">Est. fee</dt>
      <dd className="num text-right">{formatMoney(fee)}</dd>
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

function Toggle<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-2 gap-1 rounded-md border border-line p-1">
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={`num rounded-sm px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            value === option ? "bg-ink text-canvas" : "text-ink hover:bg-canvas"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <aside aria-label="Order ticket" className="rounded-md border border-line bg-paper p-4">
      <h2 className="mb-3 font-semibold">Order ticket</h2>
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
