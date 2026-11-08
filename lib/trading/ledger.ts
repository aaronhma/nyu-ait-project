// What each sale and payout made, found by replaying an account's trades in
// the order they happened. A position's cost includes the fees paid to buy
// it, so profits are after fees. Pure, so it is tested without a database.

export type LedgerEntry =
  | {
      kind: "trade";
      key: string;
      at: string;
      // Which holding it touches: account, market and side.
      position: string;
      action: "buy" | "sell";
      quantity: number;
      price: number;
      fee: number;
    }
  | { kind: "payout"; key: string; at: string; position: string; quantity: number; price: number };

// What the contracts a sale or payout closed had cost, and what they made.
// Both are null when the trades that opened the position are missing.
export type Realized = { cost: number | null; profit: number | null };

export function replay(entries: LedgerEntry[]): Map<string, Realized> {
  const held = new Map<string, { quantity: number; cost: number }>();
  const results = new Map<string, Realized>();
  const ordered = [...entries].sort((left, right) => Date.parse(left.at) - Date.parse(right.at) || rank(left) - rank(right));

  for (const entry of ordered) {
    const position = held.get(entry.position) ?? { quantity: 0, cost: 0 };
    if (entry.kind === "trade" && entry.action === "buy") {
      held.set(entry.position, {
        quantity: position.quantity + entry.quantity,
        cost: position.cost + entry.quantity * entry.price + entry.fee,
      });
      continue;
    }
    if (position.quantity <= 0) {
      results.set(entry.key, { cost: null, profit: null });
      continue;
    }
    const closed = Math.min(entry.quantity, position.quantity);
    const cost = position.cost * (closed / position.quantity);
    const proceeds = entry.quantity * entry.price - (entry.kind === "trade" ? entry.fee : 0);
    results.set(entry.key, { cost: round4(cost), profit: round4(proceeds - cost) });
    const left = position.quantity - closed;
    held.set(entry.position, left > 0 ? { quantity: left, cost: position.cost - cost } : { quantity: 0, cost: 0 });
  }
  return results;
}

// At the same instant, buys come before the sales and payouts they fund.
function rank(entry: LedgerEntry) {
  if (entry.kind === "payout") return 2;
  return entry.action === "buy" ? 0 : 1;
}

function round4(value: number) {
  return Math.round(value * 10_000) / 10_000;
}
