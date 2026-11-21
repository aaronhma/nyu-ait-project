import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "socket.io";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Board, Depth, ListedEvent } from "../markets/types";
import { createHub, GONE, type HubOptions, type Io, type Sources } from "./hub";
import type { ClientToServer, Frame, ServerToClient, SubscribeReply, Topic } from "./protocol";
import { applyEventChange, type EventChange } from "./quotes";

// A real socket.io server and real clients, over a local port. Only the
// venues are faked: each source answers with whatever `venue` holds.

type Client = Socket<ServerToClient, ClientToServer>;
type Seen = { updates: [string, Frame, string][]; beats: string[]; stale: string[]; closed: string[] };

const FED: Topic = { kind: "event", platform: "kalshi", eventId: "KXFED" };
const FED_BOOK: Topic = { kind: "depth", platform: "kalshi", eventId: "KXFED", contractId: "KXFED-CUT" };

function fedEvent(last: number, patch: Partial<ListedEvent> = {}): ListedEvent {
  return {
    platform: "kalshi",
    eventId: "KXFED",
    title: "Fed decision in December?",
    category: "Economics",
    categoryKey: "economics",
    series: "KXFED",
    tags: [],
    subtitle: "Cut",
    leadId: "KXFED-CUT",
    yesBid: last - 0.01,
    yesAsk: last + 0.01,
    chance: last,
    volume: 5_000,
    closeTime: null,
    openTime: null,
    settleTime: null,
    open: true,
    href: "/markets/kalshi/KXFED",
    images: [],
    game: null,
    contracts: ["KXFED-CUT", "KXFED-HOLD"].map((id, index) => ({
      id,
      label: id,
      yesBid: index === 0 ? last - 0.01 : 0.3,
      yesAsk: index === 0 ? last + 0.01 : 0.32,
      last: index === 0 ? last : 0.31,
      previous: null,
      volume: 100,
      openInterest: 50,
      closeTime: null,
      open: true,
      settlement: null,
      settledAt: null,
      sideNames: null,
      ticks: [{ start: 0, end: 1, step: 0.01 }],
      rules: null,
      image: null,
    })),
    ...patch,
  };
}

function book(bid: number): Depth {
  return {
    book: { bids: [{ price: bid, size: 10 }], asks: [{ price: bid + 0.02, size: 12 }] },
    trades: [],
    fetchedAt: new Date().toISOString(),
  };
}

let cleanup: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const step of cleanup.reverse()) await step();
  cleanup = [];
});

async function boot(options: HubOptions = {}) {
  const venue = {
    event: fedEvent(0.4) as ListedEvent | typeof GONE,
    depth: book(0.39),
    board: { events: [fedEvent(0.4)], fetchedAt: new Date().toISOString(), errors: [], hasMore: false } as Board,
    down: false,
    reads: 0,
  };
  const answer = async <T>(value: T) => {
    venue.reads += 1;
    if (venue.down) throw new Error("The venue did not answer.");
    return value;
  };
  const sources: Sources = {
    event: () => answer(venue.event),
    depth: () => answer({ ...venue.depth, fetchedAt: new Date().toISOString() }),
    game: () => answer(null),
    board: () => answer({ ...venue.board, fetchedAt: new Date().toISOString() }),
  };

  const http = createServer();
  const io: Io = new Server(http);
  await new Promise<void>((resolve) => http.listen(0, resolve));
  const url = `http://localhost:${(http.address() as AddressInfo).port}`;
  // Fast enough that a test sees several reads.
  const hub = createHub(io, sources, { delay: () => 15, ...options });
  cleanup.push(async () => {
    hub.close();
    await io.close();
  });

  // A browser, connected and told the hub is listening.
  async function join() {
    const socket: Client = connect(url, { transports: ["websocket"], forceNew: true });
    const seen: Seen = { updates: [], beats: [], stale: [], closed: [] };
    socket.on("update", (key, frame, at) => seen.updates.push([key, frame, at]));
    socket.on("beat", (key) => seen.beats.push(key));
    socket.on("stale", (key) => seen.stale.push(key));
    socket.on("closed", (key) => seen.closed.push(key));
    cleanup.push(async () => void socket.disconnect());
    await new Promise<void>((resolve) => socket.once("ready", resolve));
    const subscribe = (topic: unknown) =>
      new Promise<SubscribeReply>((resolve) => socket.emit("subscribe", topic as Topic, resolve));
    return { socket, seen, subscribe };
  }

  return { venue, hub, io, join, sources };
}

const eventually = (check: () => void) => vi.waitFor(check, { timeout: 2_000, interval: 5 });

describe("the live feeds", () => {
  it("sends a new subscriber the whole event, then only what moved", async () => {
    const { venue, join } = await boot();
    const { seen, subscribe } = await join();

    expect(await subscribe(FED)).toEqual({ ok: true, key: "event:kalshi:KXFED" });
    await eventually(() => expect(seen.updates).toHaveLength(1));
    const [key, first] = seen.updates[0];
    expect(key).toBe("event:kalshi:KXFED");
    expect(first).toEqual({ type: "event", event: fedEvent(0.4) });

    venue.event = fedEvent(0.45);
    await eventually(() => expect(seen.updates).toHaveLength(2));
    const change = seen.updates[1][1] as EventChange;
    expect(change).toMatchObject({ type: "quotes", quotes: [{ id: "KXFED-CUT", last: 0.45 }] });
    // One outcome moved, so one is sent, and applying it gives what the venue has.
    expect(change.type === "quotes" && change.quotes).toHaveLength(1);
    expect(applyEventChange(fedEvent(0.4), change)).toEqual(fedEvent(0.45));
  });

  it("says it looked again when nothing moved", async () => {
    const { join } = await boot();
    const { seen, subscribe } = await join();
    await subscribe(FED);
    await eventually(() => expect(seen.beats.length).toBeGreaterThan(2));
    expect(seen.updates).toHaveLength(1);
  });

  it("reads the venue once for everyone in a room, and catches a late joiner up", async () => {
    const { venue, hub, join } = await boot();
    const early = await join();
    await early.subscribe(FED);
    await eventually(() => expect(early.seen.updates).toHaveLength(1));
    venue.event = fedEvent(0.5);
    await eventually(() => expect(early.seen.updates).toHaveLength(2));

    const late = await join();
    await late.subscribe(FED);
    await eventually(() => expect(late.seen.updates).toHaveLength(1));
    // The whole event as it stands, not the change the early browser was sent.
    expect(late.seen.updates[0][1]).toEqual({ type: "event", event: fedEvent(0.5) });
    expect(hub.topics()).toEqual(["event:kalshi:KXFED"]);

    venue.event = fedEvent(0.55);
    await eventually(() => {
      expect(early.seen.updates).toHaveLength(3);
      expect(late.seen.updates).toHaveLength(2);
    });
    expect(late.seen.updates[1][1]).toEqual(early.seen.updates[2][1]);
  });

  it("sends a book whole, and only when it changed", async () => {
    const { venue, join } = await boot();
    const { seen, subscribe } = await join();
    expect(await subscribe(FED_BOOK)).toEqual({ ok: true, key: "depth:kalshi:KXFED:KXFED-CUT" });
    await eventually(() => expect(seen.beats.length).toBeGreaterThan(1));
    expect(seen.updates).toHaveLength(1);

    venue.depth = book(0.41);
    await eventually(() => expect(seen.updates).toHaveLength(2));
    expect(seen.updates[1][1]).toMatchObject({ book: { bids: [{ price: 0.41, size: 10 }] } });
  });

  it("stops reading the venue when the last browser leaves", async () => {
    const { venue, hub, join } = await boot();
    const one = await join();
    const two = await join();
    await one.subscribe(FED);
    await two.subscribe(FED);
    await eventually(() => expect(two.seen.updates).toHaveLength(1));

    one.socket.emit("unsubscribe", "event:kalshi:KXFED");
    await eventually(() => expect(one.seen.beats.length).toBeLessThan(two.seen.beats.length));
    expect(hub.topics()).toEqual(["event:kalshi:KXFED"]);

    two.socket.disconnect();
    await eventually(() => expect(hub.topics()).toEqual([]));
    const reads = venue.reads;
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(venue.reads).toBe(reads);
  });

  it("says when the venue stops answering, and carries on when it is back", async () => {
    const { venue, join } = await boot();
    const { seen, subscribe } = await join();
    await subscribe(FED);
    await eventually(() => expect(seen.updates).toHaveLength(1));

    venue.down = true;
    await eventually(() => expect(seen.stale.length).toBeGreaterThan(0));
    venue.down = false;
    venue.event = fedEvent(0.6);
    await eventually(() => expect(seen.updates).toHaveLength(2));
    expect(seen.updates[1][1]).toMatchObject({ type: "quotes" });
  });

  it("closes a topic the venue does not list", async () => {
    const { venue, hub, join } = await boot();
    venue.event = GONE;
    const { seen, subscribe } = await join();
    await subscribe(FED);
    await eventually(() => expect(seen.closed).toEqual(["event:kalshi:KXFED"]));
    expect(hub.topics()).toEqual([]);
    expect(seen.updates).toHaveLength(0);
  });

  it("refuses what is not a topic, and more topics than one browser may follow", async () => {
    const { hub, join } = await boot({ maxTopics: 2 });
    const { subscribe } = await join();
    expect(await subscribe({ kind: "event", platform: "nasdaq", eventId: "AAPL" })).toEqual({
      ok: false,
      error: "Unknown topic.",
    });
    expect(await subscribe("event:kalshi:KXFED")).toMatchObject({ ok: false });

    expect(await subscribe(FED)).toMatchObject({ ok: true });
    expect(await subscribe(FED_BOOK)).toMatchObject({ ok: true });
    expect(await subscribe({ kind: "game", platform: "kalshi", eventId: "KXFED" })).toEqual({
      ok: false,
      error: "Too many subscriptions.",
    });
    // Asking again for one it already follows is not one more.
    expect(await subscribe(FED)).toMatchObject({ ok: true });
    expect(hub.topics().sort()).toEqual(["depth:kalshi:KXFED:KXFED-CUT", "event:kalshi:KXFED"]);
  });

  it("refuses new feeds once as many are running as the server allows", async () => {
    const { join } = await boot({ maxFeeds: 1 });
    const { subscribe } = await join();
    expect(await subscribe(FED)).toMatchObject({ ok: true });
    expect(await subscribe(FED_BOOK)).toEqual({ ok: false, error: "The live feed is full." });
  });

  it("starts listening to browsers that connected before it", async () => {
    const { hub, io, sources, join } = await boot();
    const { socket, seen, subscribe } = await join();
    hub.close();

    const again = new Promise<void>((resolve) => socket.once("ready", resolve));
    const next = createHub(io, sources, { delay: () => 15 });
    cleanup.push(async () => next.close());
    await again;
    expect(await subscribe(FED)).toMatchObject({ ok: true });
    await eventually(() => expect(seen.updates).toHaveLength(1));
  });
});
