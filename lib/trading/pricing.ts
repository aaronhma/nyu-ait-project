import type { Contract, Platform, Tick } from "@/lib/markets/types";

export type Action = "buy" | "sell";
export type Side = "yes" | "no";

// Prices are dollars kept to 4 decimals (0.5600 is 56¢), as in the database.
export function round4(value: number) {
  return Math.round(value * 10_000) / 10_000;
}

// What an order fills at right now: buys pay the ask, sells get the bid.
// A NO price is $1 minus the YES price, so buying YES and selling NO both meet
// the YES ask, while selling YES and buying NO meet the YES bid.
// Null when nobody is on the other side.
export function fillPrice(quote: Pick<Contract, "yesBid" | "yesAsk">, action: Action, side: Side) {
  const yes = (action === "buy") === (side === "yes") ? quote.yesAsk : quote.yesBid;
  if (yes == null) return null;
  const price = side === "yes" ? yes : round4(1 - yes);
  return price > 0 && price < 1 ? price : null;
}

// Does a limit order trade at this price? Buys need the price at or under the
// limit, sells at or over it.
export function reaches(action: Action, price: number | null, limit: number) {
  return price != null && (action === "buy" ? price <= limit : price >= limit);
}

// The nearest price on the market's ticks, strictly between 0 and $1.
export function snapPrice(ticks: Tick[], price: number) {
  const first = ticks[0];
  const last = ticks[ticks.length - 1];
  const band =
    ticks.find((tick) => price >= tick.start && price <= tick.end) ?? (price < first.start ? first : last);
  const steps = Math.round((Math.min(Math.max(price, band.start), band.end) - band.start) / band.step);
  const lowest = round4(first.start === 0 ? first.step : first.start);
  const highest = round4(last.end === 1 ? 1 - last.step : last.end);
  return Math.min(Math.max(round4(band.start + steps * band.step), lowest), highest);
}

export function isOnTick(ticks: Tick[], price: number) {
  return Number.isFinite(price) && snapPrice(ticks, price) === round4(price);
}

// What the venue would charge, so paper results match real ones.
//   Kalshi:        7% × C × P × (1 − P), rounded up to the cent.
//   Polymarket US: 9.5% × C × P × (1 − P) at the entry fee tier, rounded to the
//                  nearest cent, half to even.
// Only orders that trade immediately (takers) pay. Resting orders that fill
// later (makers) pay nothing, as on both venues' standard schedules.
export function tradingFee(platform: Platform, contracts: number, price: number, maker = false) {
  if (maker) return 0;
  // C × P × (1 − P) in units of 10^-8 dollars, as an exact integer.
  const p = Math.round(price * 10_000);
  const spread = contracts * p * (10_000 - p);
  const cents = platform === "kalshi" ? Math.ceil((7 * spread) / 1e8) : roundHalfEven((95 * spread) / 1e9);
  return cents / 100;
}

function roundHalfEven(value: number) {
  const floor = Math.floor(value);
  if (value - floor !== 0.5) return Math.round(value);
  return floor % 2 === 0 ? floor : floor + 1;
}
