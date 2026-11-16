import { describe, expect, it } from "vitest";
import {
  alertName,
  alertPrice,
  countUnseen,
  crossed,
  headlineAlerts,
  judge,
  lastTriggered,
  parseAlertEdit,
  parseAlertRequest,
  sortAlerts,
  type AlertRow,
} from "./model";

const quote = (yesBid: number | null, yesAsk: number | null, last: number | null, settlement: number | null = null) => ({
  yesBid,
  yesAsk,
  last,
  settlement,
});

describe("the price alerts watch", () => {
  it("is halfway between the best bid and ask", () => {
    expect(alertPrice(quote(0.55, 0.57, 0.4))).toBe(0.56);
    expect(alertPrice(quote(0.56, 0.57, null))).toBe(0.565);
  });

  it("falls back to the last price when a side of the book is empty", () => {
    // Kalshi sends 0 and $1 for an empty side, which would read as 50¢.
    expect(alertPrice(quote(0, 1, 0.42))).toBe(0.42);
    expect(alertPrice(quote(null, 0.3, 0.25))).toBe(0.25);
    expect(alertPrice(quote(0.4, null, null))).toBe(0.4);
    expect(alertPrice(quote(null, null, null))).toBeNull();
  });

  it("is the payout once the market resolves", () => {
    expect(alertPrice(quote(0.55, 0.57, 0.56, 1))).toBe(1);
    expect(alertPrice(quote(null, null, 0.56, 0))).toBe(0);
  });
});

describe("triggering", () => {
  it("counts touching the level", () => {
    expect(crossed("above", 0.65, 0.65)).toBe(true);
    expect(crossed("above", 0.649, 0.65)).toBe(false);
    expect(crossed("below", 0.25, 0.25)).toBe(true);
    expect(crossed("below", 0.251, 0.25)).toBe(false);
    expect(crossed("above", null, 0.65)).toBe(false);
  });

  it("holds until the price gets there", () => {
    expect(judge("above", 0.65, quote(0.55, 0.57, 0.56))).toBe("hold");
    expect(judge("above", 0.65, quote(0.64, 0.66, 0.56))).toBe("trigger");
    expect(judge("below", 0.25, quote(0.33, 0.35, 0.34))).toBe("hold");
    expect(judge("below", 0.25, quote(0.24, 0.26, 0.34))).toBe("trigger");
    // Nothing to compare yet.
    expect(judge("above", 0.65, quote(null, null, null))).toBe("hold");
  });

  it("triggers on a payout that reaches the level, and expires on one that can't", () => {
    expect(judge("above", 0.65, quote(null, null, 0.5, 1))).toBe("trigger");
    expect(judge("below", 0.25, quote(null, null, 0.5, 0))).toBe("trigger");
    expect(judge("above", 0.65, quote(null, null, 0.5, 0))).toBe("expire");
    expect(judge("below", 0.25, quote(null, null, 0.5, 1))).toBe("expire");
  });
});

describe("an alert request", () => {
  const request = { platform: "kalshi", eventId: "KXFED-26DEC", contractId: "KXFED-26DEC-HOLD", condition: "above", price: 0.65 };

  it("keeps the level to a tenth of a cent and trims the note", () => {
    expect(parseAlertRequest({ ...request, price: 0.65349, note: "  take profit?  " })).toEqual({
      ...request,
      price: 0.653,
      note: "take profit?",
    });
    expect(parseAlertRequest({ ...request, note: "   " })).toMatchObject({ note: null });
    expect(parseAlertRequest(request)).toMatchObject({ note: null });
  });

  it("says what is wrong", () => {
    expect(parseAlertRequest(null)).toBe("Choose a market first.");
    expect(parseAlertRequest({ ...request, contractId: 7 })).toBe("Choose a market first.");
    expect(parseAlertRequest({ ...request, condition: "sideways" })).toBe("Choose rises above or falls below.");
    for (const price of [0, 1, -0.2, 1.5, 0.0004, "0.65", Number.NaN]) {
      expect(parseAlertRequest({ ...request, price })).toBe("Enter a price between 0¢ and 100¢.");
    }
    expect(parseAlertRequest({ ...request, note: "x".repeat(281) })).toBe("Keep the note under 280 characters.");
    expect(parseAlertRequest({ ...request, note: 5 })).toBe("Keep the note under 280 characters.");
  });
});

describe("a change to an alert", () => {
  it("takes a new level and note, and needs no market", () => {
    expect(parseAlertEdit({ condition: "below", price: 0.40449, note: " cut it " })).toEqual({
      condition: "below",
      price: 0.404,
      note: "cut it",
    });
    expect(parseAlertEdit({ condition: "above", price: 0.7 })).toEqual({ condition: "above", price: 0.7, note: null });
  });

  it("says what is wrong", () => {
    expect(parseAlertEdit(null)).toBe("Choose rises above or falls below.");
    expect(parseAlertEdit({ condition: "above", price: 1 })).toBe("Enter a price between 0¢ and 100¢.");
    expect(parseAlertEdit({ condition: "above", price: 0.5, note: "x".repeat(281) })).toBe(
      "Keep the note under 280 characters.",
    );
  });
});

describe("listing alerts", () => {
  const row = (id: string, status: AlertRow["status"], createdAt: string, triggeredAt: string | null = null) =>
    ({ id, status, createdAt, triggeredAt }) as AlertRow;

  it("puts waiting alerts first, then the latest triggers, then expired ones", () => {
    const sorted = sortAlerts([
      row("expired", "canceled", "2026-11-10T10:00:00Z"),
      row("fired-early", "triggered", "2026-11-09T10:00:00Z", "2026-11-11T08:00:00Z"),
      row("old", "active", "2026-11-01T10:00:00Z"),
      row("fired-late", "triggered", "2026-11-02T10:00:00Z", "2026-11-12T08:00:00Z"),
      row("new", "active", "2026-11-12T10:00:00Z"),
    ]);
    expect(sorted.map((alert) => alert.id)).toEqual(["new", "old", "fired-late", "fired-early", "expired"]);
  });

  it("leads a short list with the ones that went off, and leaves expired ones out", () => {
    const listed = headlineAlerts([
      row("waiting", "active", "2026-11-12T10:00:00Z"),
      row("fired", "triggered", "2026-11-02T10:00:00Z", "2026-11-12T08:00:00Z"),
      row("expired", "canceled", "2026-11-10T10:00:00Z"),
    ]);
    expect(listed.map((alert) => alert.id)).toEqual(["fired", "waiting"]);
  });

  it("counts the alerts that went off since the bell was last opened", () => {
    const rows = [
      row("waiting", "active", "2026-11-12T10:00:00Z"),
      // The database's timestamps end in +00:00, not Z.
      row("fired-late", "triggered", "2026-11-02T10:00:00Z", "2026-11-12T08:00:00+00:00"),
      row("fired-early", "triggered", "2026-11-09T10:00:00Z", "2026-11-11T08:00:00+00:00"),
      row("expired", "canceled", "2026-11-10T10:00:00Z"),
    ];
    expect(countUnseen(rows, 0)).toBe(2);
    expect(countUnseen(rows, Date.parse("2026-11-11T08:00:00Z"))).toBe(1);
    // Opening the bell sees everything up to the latest trigger.
    expect(lastTriggered(rows)).toBe(Date.parse("2026-11-12T08:00:00Z"));
    expect(countUnseen(rows, lastTriggered(rows))).toBe(0);
    expect(lastTriggered([])).toBe(0);
  });

  it("names an alert by its market and outcome", () => {
    expect(alertName({ title: "Fed decision in December", outcome: "Hold rates" })).toBe(
      "Fed decision in December · Hold rates",
    );
    expect(alertName({ title: "Will it rain in NYC tomorrow?", outcome: null })).toBe("Will it rain in NYC tomorrow?");
  });
});
