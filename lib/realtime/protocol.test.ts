import { describe, expect, it } from "vitest";
import { nextDelay } from "./pace";
import { parseTopic, topicKey } from "./protocol";

describe("topics", () => {
  it("accepts an event, its game, and one of its outcomes", () => {
    expect(parseTopic({ kind: "event", platform: "kalshi", eventId: "KXFED-26DEC" })).toEqual({
      kind: "event",
      platform: "kalshi",
      eventId: "KXFED-26DEC",
    });
    expect(parseTopic({ kind: "game", platform: "polymarketus", eventId: "4821" })).toEqual({
      kind: "game",
      platform: "polymarketus",
      eventId: "4821",
    });
    expect(
      parseTopic({ kind: "depth", platform: "kalshi", eventId: "KXFED-26DEC", contractId: "KXFED-26DEC-T4.25" }),
    ).toEqual({ kind: "depth", platform: "kalshi", eventId: "KXFED-26DEC", contractId: "KXFED-26DEC-T4.25" });
  });

  it("drops anything else a browser adds to a topic", () => {
    expect(parseTopic({ kind: "event", platform: "kalshi", eventId: "KXFED", contractId: "X", admin: true })).toEqual({
      kind: "event",
      platform: "kalshi",
      eventId: "KXFED",
    });
  });

  it("refuses what is not a topic", () => {
    expect(parseTopic(null)).toBeNull();
    expect(parseTopic("event:kalshi:KXFED")).toBeNull();
    expect(parseTopic({ kind: "orders", platform: "kalshi", eventId: "KXFED" })).toBeNull();
    expect(parseTopic({ kind: "event", platform: "all", eventId: "KXFED" })).toBeNull();
    expect(parseTopic({ kind: "event", platform: "nasdaq", eventId: "KXFED" })).toBeNull();
    // Polymarket US events are numbered.
    expect(parseTopic({ kind: "event", platform: "polymarketus", eventId: "../admin" })).toBeNull();
    expect(parseTopic({ kind: "event", platform: "kalshi", eventId: 12 })).toBeNull();
    expect(parseTopic({ kind: "depth", platform: "kalshi", eventId: "KXFED" })).toBeNull();
    expect(parseTopic({ kind: "depth", platform: "kalshi", eventId: "KXFED", contractId: "a b" })).toBeNull();
    expect(parseTopic({ kind: "board" })).toBeNull();
  });

  it("reads a board's filters the way the page does", () => {
    expect(parseTopic({ kind: "board", query: { q: "  fed  ", venue: "kalshi", sort: "closing", page: 2 } })).toEqual({
      kind: "board",
      query: { q: "fed", venue: "kalshi", category: "all", sort: "closing", page: 2 },
    });
    // Unknown filters fall back, and the view is not part of the data.
    expect(parseTopic({ kind: "board", query: { venue: "nyse", page: "99", view: "list" } })).toEqual({
      kind: "board",
      query: { q: "", venue: "all", category: "all", sort: "volume", page: 5 },
    });
  });

  it("gives each topic a key of its own", () => {
    const event = { platform: "kalshi", eventId: "KXFED" } as const;
    expect(topicKey({ kind: "event", ...event })).toBe("event:kalshi:KXFED");
    expect(topicKey({ kind: "game", ...event })).toBe("game:kalshi:KXFED");
    expect(topicKey({ kind: "depth", ...event, contractId: "KXFED-T4" })).toBe("depth:kalshi:KXFED:KXFED-T4");
  });

  it("puts the same board search in one room, however it was typed", () => {
    const query = { venue: "all", category: "sports", sort: "volume", page: 1 } as const;
    expect(topicKey({ kind: "board", query: { ...query, q: "NBA" } })).toBe("board:all:sports:volume:1:nba");
    expect(topicKey({ kind: "board", query: { ...query, q: "nba" } })).toBe("board:all:sports:volume:1:nba");
  });
});

describe("a feed's pace", () => {
  it("keeps its own while the market moves, and halves once it has gone quiet", () => {
    expect(nextDelay(2_000, 0, 0)).toBe(2_000);
    expect(nextDelay(2_000, 0, 29_000)).toBe(2_000);
    expect(nextDelay(2_000, 0, 30_000)).toBe(4_000);
  });

  it("waits longer after each failure in a row, up to half a minute", () => {
    expect(nextDelay(2_000, 1, 0)).toBe(4_000);
    expect(nextDelay(2_000, 2, 0)).toBe(8_000);
    expect(nextDelay(2_000, 3, 60_000)).toBe(16_000);
    expect(nextDelay(2_000, 9, 0)).toBe(30_000);
    expect(nextDelay(10_000, 4, 0)).toBe(30_000);
  });
});
