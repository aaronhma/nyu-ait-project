import { describe, expect, it } from "vitest";
import { formatAgo } from "../markets/format";
import { replay, type LedgerEntry } from "./ledger";

const buy = (key: string, at: string, quantity: number, price: number, fee = 0): LedgerEntry => ({
  kind: "trade",
  key,
  at,
  position: "acct:fed:yes",
  action: "buy",
  quantity,
  price,
  fee,
});
const sell = (key: string, at: string, quantity: number, price: number, fee = 0): LedgerEntry => ({
  ...buy(key, at, quantity, price, fee),
  action: "sell",
} as LedgerEntry);
const payout = (key: string, at: string, quantity: number, price: number): LedgerEntry => ({
  kind: "payout",
  key,
  at,
  position: "acct:fed:yes",
  quantity,
  price,
});

describe("realized profit", () => {
  it("charges a sale its share of the average cost, fees included", () => {
    const results = replay([
      buy("b1", "2026-11-01T10:00:00Z", 10, 0.4, 0.1),
      buy("b2", "2026-11-01T11:00:00Z", 10, 0.6, 0.1),
      sell("s1", "2026-11-02T10:00:00Z", 5, 0.7, 0.05),
    ]);
    // 20 contracts cost $10.20, so 5 cost $2.55. 5 × 70¢ − 5¢ = $3.45.
    expect(results.get("s1")).toEqual({ cost: 2.55, profit: 0.9 });
    expect(results.has("b1")).toBe(false);
  });

  it("wins and loses on payouts, after what was sold", () => {
    const won = replay([
      buy("b1", "2026-11-01T10:00:00Z", 10, 0.3),
      sell("s1", "2026-11-02T10:00:00Z", 4, 0.5),
      payout("p1", "2026-11-03T10:00:00Z", 6, 1),
    ]);
    expect(won.get("s1")).toEqual({ cost: 1.2, profit: 0.8 });
    expect(won.get("p1")).toEqual({ cost: 1.8, profit: 4.2 });

    const lost = replay([buy("b1", "2026-11-01T10:00:00Z", 10, 0.3, 0.2), payout("p1", "2026-11-03T10:00:00Z", 10, 0)]);
    expect(lost.get("p1")).toEqual({ cost: 3.2, profit: -3.2 });
  });

  it("replays in time order, not input order, and starts over after a position closes", () => {
    const results = replay([
      payout("p2", "2026-11-05T10:00:00Z", 10, 1),
      buy("b2", "2026-11-04T10:00:00Z", 10, 0.8),
      payout("p1", "2026-11-03T10:00:00Z", 10, 0),
      buy("b1", "2026-11-01T10:00:00Z", 10, 0.2),
    ]);
    expect(results.get("p1")?.profit).toBe(-2);
    expect(results.get("p2")?.profit).toBe(2);
  });

  it("does not guess when the opening trades are missing", () => {
    expect(replay([sell("s1", "2026-11-02T10:00:00Z", 5, 0.7)]).get("s1")).toEqual({ cost: null, profit: null });
  });
});

describe("relative time", () => {
  const now = Date.parse("2026-11-08T12:00:00Z");
  it("counts minutes, hours and days, then gives the date", () => {
    expect(formatAgo("2026-11-08T11:59:30Z", now)).toBe("just now");
    expect(formatAgo("2026-11-08T11:15:00Z", now)).toBe("45m ago");
    expect(formatAgo("2026-11-08T07:00:00Z", now)).toBe("5h ago");
    expect(formatAgo("2026-10-18T12:00:00Z", now)).toBe("21d ago");
    expect(formatAgo("2026-09-01T16:00:00Z", now)).toBe("Sep 1");
    expect(formatAgo("2025-09-01T16:00:00Z", now)).toBe("Sep 1, 2025");
    expect(formatAgo("nope", now)).toBe("—");
  });
});
