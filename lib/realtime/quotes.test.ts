import { describe, expect, it } from "vitest";
import type { Board, Contract, ListedEvent, LiveScore } from "../markets/types";
import { applyBoardChange, applyEventChange, diffBoard, diffEvent } from "./quotes";

function contract(id: string, patch: Partial<Contract> = {}): Contract {
  return {
    id,
    label: id,
    yesBid: 0.4,
    yesAsk: 0.42,
    last: 0.41,
    previous: 0.38,
    volume: 1_000,
    openInterest: 500,
    closeTime: "2026-12-01T00:00:00Z",
    open: true,
    settlement: null,
    settledAt: null,
    sideNames: null,
    ticks: [{ start: 0, end: 1, step: 0.01 }],
    rules: "Resolves Yes if it happens.",
    image: null,
    ...patch,
  };
}

function event(eventId: string, contracts: Contract[], patch: Partial<ListedEvent> = {}): ListedEvent {
  return {
    platform: "kalshi",
    eventId,
    title: `Event ${eventId}`,
    category: "Economics",
    categoryKey: "economics",
    series: null,
    tags: [],
    subtitle: contracts[0].label,
    leadId: contracts[0].id,
    yesBid: contracts[0].yesBid,
    yesAsk: contracts[0].yesAsk,
    chance: contracts[0].last,
    volume: 2_000,
    closeTime: "2026-12-01T00:00:00Z",
    openTime: null,
    settleTime: null,
    open: true,
    href: `/markets/kalshi/${eventId}`,
    images: [],
    contracts,
    game: null,
    ...patch,
  };
}

function score(status: string): LiveScore {
  const team = { id: null, name: "Team", short: null, logo: null, record: null, score: 7, note: null };
  return {
    sport: "football",
    league: "NFL",
    phase: "live",
    status,
    start: null,
    teams: [team, team],
    possession: null,
    situation: null,
    periods: [],
    points: null,
    lastPlay: null,
    delayed: false,
  };
}

function board(events: ListedEvent[], patch: Partial<Board> = {}): Board {
  return { events, fetchedAt: "2026-11-21T12:00:00.000Z", errors: [], hasMore: false, ...patch };
}

describe("an event's changes", () => {
  const before = event("FED", [contract("CUT"), contract("HOLD")]);

  it("sends the whole event to a browser that has none", () => {
    expect(diffEvent(null, before)).toEqual({ type: "event", event: before });
  });

  it("sends nothing when nothing moved", () => {
    expect(diffEvent(before, structuredClone(before))).toBeNull();
  });

  it("sends only the outcomes that moved, and applying them gives the new event", () => {
    const after = event("FED", [contract("CUT", { yesBid: 0.44, yesAsk: 0.45, last: 0.45 }), contract("HOLD")], {
      yesBid: 0.44,
      yesAsk: 0.45,
      chance: 0.45,
    });
    const change = diffEvent(before, after);
    expect(change).toEqual({
      type: "quotes",
      head: { yesBid: 0.44, yesAsk: 0.45, chance: 0.45, volume: 2_000 },
      quotes: [{ id: "CUT", yesBid: 0.44, yesAsk: 0.45, last: 0.45, previous: 0.38, volume: 1_000, openInterest: 500 }],
    });
    expect(applyEventChange(before, change!)).toEqual(after);
  });

  it("keeps the outcomes that did not move as they were", () => {
    const after = event("FED", [contract("CUT", { last: 0.5 }), contract("HOLD")]);
    const applied = applyEventChange(before, diffEvent(before, after)!);
    expect(applied.contracts[1]).toBe(before.contracts[1]);
  });

  it("sends the event's own volume when only that moved", () => {
    const after = { ...before, volume: 2_500 };
    const change = diffEvent(before, after);
    expect(change).toMatchObject({ type: "quotes", quotes: [], head: { volume: 2_500 } });
    expect(applyEventChange(before, change!)).toEqual(after);
  });

  it("sends the whole event when an outcome closes, or their order changes", () => {
    const closed = event("FED", [contract("CUT", { open: false, settlement: 1 }), contract("HOLD")]);
    expect(diffEvent(before, closed)).toEqual({ type: "event", event: closed });

    const reordered = event("FED", [contract("HOLD"), contract("CUT")], { subtitle: "CUT", leadId: "CUT" });
    expect(diffEvent(before, reordered)).toEqual({ type: "event", event: reordered });
  });

  it("sends a game's score as a change, and says when it clears", () => {
    const game = { id: "g1", timeline: true, stats: true };
    const first = event("NFL", [contract("HOU")], { game: { ...game, score: score("Q1 9:00") } });
    const second = event("NFL", [contract("HOU")], { game: { ...game, score: score("Q1 8:41") } });
    const cleared = event("NFL", [contract("HOU")], { game: { ...game, score: null } });

    const moved = diffEvent(first, second);
    expect(moved).toMatchObject({ type: "quotes", quotes: [], score: { status: "Q1 8:41" } });
    expect(applyEventChange(first, moved!)).toEqual(second);

    const gone = diffEvent(second, cleared);
    expect(gone).toMatchObject({ type: "quotes", score: null });
    expect(applyEventChange(second, gone!)).toEqual(cleared);

    // Unchanged, the score is left out, and applying the change keeps it.
    const priced = event("NFL", [contract("HOU", { last: 0.6 })], { game: { ...game, score: score("Q1 8:41") } });
    const quote = diffEvent(second, priced)!;
    expect(quote).not.toHaveProperty("score");
    expect(applyEventChange(second, quote).game?.score?.status).toBe("Q1 8:41");
  });
});

describe("a board's changes", () => {
  const fed = event("FED", [contract("CUT")]);
  const cpi = event("CPI", [contract("ABOVE")]);
  const before = board([fed, cpi]);

  it("sends the whole board to a browser that has none", () => {
    expect(diffBoard(null, before)).toEqual({ type: "board", board: before });
  });

  it("sends nothing when only the time it was read changed", () => {
    expect(diffBoard(before, board([fed, cpi], { fetchedAt: "2026-11-21T12:00:10.000Z" }))).toBeNull();
  });

  it("sends only the events that moved, each by its key", () => {
    const moved = event("CPI", [contract("ABOVE", { last: 0.7 })]);
    const after = board([fed, moved], { fetchedAt: "2026-11-21T12:00:10.000Z" });
    const change = diffBoard(before, after);
    expect(change).toMatchObject({ type: "events", changes: [{ key: "kalshi:CPI", change: { type: "quotes" } }] });

    const applied = applyBoardChange(before, change!, after.fetchedAt);
    expect(applied).toEqual(after);
    expect(applied.events[0]).toBe(fed);
  });

  it("sends the whole board when its events or their order change", () => {
    const reordered = board([cpi, fed]);
    expect(diffBoard(before, reordered)).toEqual({ type: "board", board: reordered });

    const failing = board([fed, cpi], { errors: ["Kalshi did not answer."] });
    expect(diffBoard(before, failing)).toEqual({ type: "board", board: failing });
  });
});
