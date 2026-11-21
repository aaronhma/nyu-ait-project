import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "socket.io";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Depth, ListedEvent } from "../markets/types";
import { createHub, type HubOptions, type Io, type Sources } from "./hub";
import type { DepthTopic, EventTopic } from "./protocol";
import type { EventChange } from "./quotes";

// follow() is the browser's end of the feeds. Here it runs in Node against a
// real hub, with the few browser globals it reads stood in for: the page's
// address, whether the tab is hidden, and the window's timers.

const FED: EventTopic = { kind: "event", platform: "kalshi", eventId: "KXFED" };
const BOOK: DepthTopic = { kind: "depth", platform: "kalshi", eventId: "KXFED", contractId: "KXFED-CUT" };

// The window's timers run this many times faster, so the waits follow() is
// built around (seconds for a slow subscription, longer for a hidden tab)
// pass in a test. The socket's own timers are not the window's, and keep time.
let speed = 25;

function fed(last: number): ListedEvent {
  return {
    platform: "kalshi",
    eventId: "KXFED",
    title: "Fed decision in December?",
    category: "Economics",
    categoryKey: "economics",
    series: null,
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
    contracts: [
      {
        id: "KXFED-CUT",
        label: "Cut",
        yesBid: last - 0.01,
        yesAsk: last + 0.01,
        last,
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
      },
    ],
  };
}

let cleanup: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  // Everything unfollows, and the idle connection closes at once.
  speed = 5_000;
  for (const step of cleanup.reverse()) await step();
  cleanup = [];
  speed = 25;
  vi.unstubAllGlobals();
});

const eventually = (check: () => void) => vi.waitFor(check, { timeout: 4_000, interval: 5 });

async function boot({ realtime = true, ...options }: HubOptions & { realtime?: boolean } = {}) {
  const venue = {
    event: fed(0.4),
    // Set to hold the book back, as a venue slow to answer would.
    bookHeld: null as Promise<void> | null,
  };
  const sources: Sources = {
    event: async () => venue.event,
    depth: async (): Promise<Depth> => {
      await venue.bookHeld;
      return { book: { bids: [{ price: 0.39, size: 10 }], asks: [] }, trades: [], fetchedAt: new Date().toISOString() };
    },
    game: async () => null,
    board: async () => ({ events: [], fetchedAt: new Date().toISOString(), errors: [], hasMore: false }),
  };

  const http = createServer();
  const io: Io = new Server(http);
  await new Promise<void>((resolve) => http.listen(0, resolve));
  const { port } = http.address() as AddressInfo;
  const hub = createHub(io, sources, { delay: () => 15, ...options });

  const visibility: (() => void)[] = [];
  const page = {
    hidden: false,
    documentElement: { dataset: realtime ? { realtime: "on" } : {} },
    addEventListener: (_type: string, listener: () => void) => visibility.push(listener),
  };
  vi.stubGlobal("document", page);
  vi.stubGlobal("location", { protocol: "http:", host: `localhost:${port}`, hostname: "localhost", port: String(port) });
  vi.stubGlobal("window", {
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms / speed),
    clearTimeout: (id: ReturnType<typeof setTimeout> | undefined) => clearTimeout(id),
  });

  // A module of its own for each test: the connection is the module's.
  vi.resetModules();
  const { follow } = await import("./client");
  cleanup.push(async () => {
    // Long enough for the unfollowed topics to be let go and the connection to close.
    await new Promise((resolve) => setTimeout(resolve, 40));
    hub.close();
    await io.close();
  });

  // Something on the page following a topic, and a record of what it was told.
  function watch<T extends EventTopic | DepthTopic>(topic: T) {
    const seen = { frames: [] as unknown[], beats: 0, stale: [] as boolean[], asking: 0, asked: 0 };
    const stop = follow(
      topic as EventTopic,
      {
        update: (frame) => seen.frames.push(frame),
        beat: () => (seen.beats += 1),
        stale: (stale) => seen.stale.push(stale),
      },
      () => {
        seen.asked += 1;
        seen.asking += 1;
        return () => (seen.asking -= 1);
      },
    );
    cleanup.push(stop);
    return { seen, stop };
  }

  function setHidden(hidden: boolean) {
    page.hidden = hidden;
    for (const listener of visibility) listener();
  }

  return { venue, hub, io, watch, setHidden };
}

describe("following a topic from the browser", () => {
  it("only asks for itself under a server with no live feeds", async () => {
    const { io, watch } = await boot({ realtime: false });
    const { seen, stop } = watch(FED);
    expect(seen.asking).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(io.engine.clientsCount).toBe(0);
    expect(seen.frames).toHaveLength(0);
    stop();
    expect(seen.asking).toBe(0);
  });

  it("asks for itself until the socket delivers, then leaves it to the socket", async () => {
    const { venue, watch } = await boot();
    const { seen } = watch(FED);
    // Not connected yet, so the page does not wait on the socket.
    expect(seen.asking).toBe(1);

    await eventually(() => expect(seen.frames).toHaveLength(1));
    expect(seen.frames[0]).toEqual({ type: "event", event: fed(0.4) });
    expect(seen.asking).toBe(0);
    expect(seen.stale.at(-1)).toBe(false);

    venue.event = fed(0.47);
    await eventually(() => expect(seen.frames).toHaveLength(2));
    expect(seen.frames[1] as EventChange).toMatchObject({ type: "quotes", quotes: [{ id: "KXFED-CUT", last: 0.47 }] });
    await eventually(() => expect(seen.beats).toBeGreaterThan(0));
    // The socket carried all of it.
    expect(seen.asked).toBe(1);
  });

  it("asks for itself again while the connection is down, and is caught up when it returns", async () => {
    const { venue, io, watch } = await boot();
    const { seen } = watch(FED);
    await eventually(() => expect(seen.frames).toHaveLength(1));
    expect(seen.asking).toBe(0);

    // The connection drops under the socket, as a restarted server's would.
    for (const socket of io.of("/").sockets.values()) socket.conn.close();
    await eventually(() => expect(seen.asking).toBe(1));
    venue.event = fed(0.52);

    // Reconnected, it is sent the whole event, not a change to one it may have missed.
    await eventually(() => expect(seen.frames.length).toBeGreaterThan(1));
    expect(seen.frames.at(-1)).toEqual({ type: "event", event: fed(0.52) });
    expect(seen.asking).toBe(0);
  });

  it("lets the server stop reading once nothing on the page follows the topic", async () => {
    const { hub, watch } = await boot();
    const { seen, stop } = watch(FED);
    await eventually(() => expect(seen.frames).toHaveLength(1));
    expect(hub.topics()).toEqual(["event:kalshi:KXFED"]);

    stop();
    await eventually(() => expect(hub.topics()).toEqual([]));
    const frames = seen.frames.length + seen.beats;
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(seen.frames.length + seen.beats).toBe(frames);
  });

  it("keeps the feed through an effect that runs again, and catches the new follower up", async () => {
    const { venue, hub, watch } = await boot();
    const first = watch(FED);
    await eventually(() => expect(first.seen.frames).toHaveLength(1));
    venue.event = fed(0.44);
    await eventually(() => expect(first.seen.frames).toHaveLength(2));

    first.stop();
    const second = watch(FED);
    await eventually(() => expect(second.seen.frames).toHaveLength(1));
    // The whole event as it stands, and never a need to ask for it.
    expect(second.seen.frames[0]).toEqual({ type: "event", event: fed(0.44) });
    expect(second.seen.asked).toBe(0);
    expect(hub.topics()).toEqual(["event:kalshi:KXFED"]);
    expect(first.seen.frames).toHaveLength(2);
  });

  it("asks for itself when a subscription is slow to deliver, until it does", async () => {
    const { venue, watch } = await boot();
    const page = watch(FED);
    await eventually(() => expect(page.seen.frames).toHaveLength(1));

    let release = () => {};
    venue.bookHeld = new Promise((resolve) => (release = resolve));
    const book = watch(BOOK);
    // Connected, so the socket is given a moment first.
    expect(book.seen.asking).toBe(0);
    await eventually(() => expect(book.seen.asking).toBe(1));
    expect(book.seen.frames).toHaveLength(0);

    release();
    await eventually(() => expect(book.seen.frames).toHaveLength(1));
    expect(book.seen.asking).toBe(0);
  });

  it("asks for itself when the server refuses the subscription", async () => {
    const { watch } = await boot({ maxTopics: 1 });
    const page = watch(FED);
    await eventually(() => expect(page.seen.frames).toHaveLength(1));

    const book = watch(BOOK);
    await eventually(() => expect(book.seen.asking).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(book.seen.frames).toHaveLength(0);
    // The topic it does follow is untouched.
    expect(page.seen.asking).toBe(0);
  });

  it("closes the connection while the tab is hidden, and picks up where the market is on return", async () => {
    const { venue, hub, io, watch, setHidden } = await boot();
    const { seen } = watch(FED);
    await eventually(() => expect(seen.frames).toHaveLength(1));

    setHidden(true);
    await eventually(() => expect(io.engine.clientsCount).toBe(0));
    await eventually(() => expect(hub.topics()).toEqual([]));
    venue.event = fed(0.6);

    setHidden(false);
    await eventually(() => expect(seen.frames.at(-1)).toEqual({ type: "event", event: fed(0.6) }));
    expect(hub.topics()).toEqual(["event:kalshi:KXFED"]);
    expect(seen.asking).toBe(0);
  });

  it("does not close the connection for a tab that was only hidden a moment", async () => {
    const { io, watch, setHidden } = await boot();
    const { seen } = watch(FED);
    await eventually(() => expect(seen.frames).toHaveLength(1));

    setHidden(true);
    setHidden(false);
    // Past when a hidden tab's connection would have closed.
    await new Promise((resolve) => setTimeout(resolve, 15_000 / speed + 100));
    expect(io.engine.clientsCount).toBe(1);
    expect(seen.asked).toBe(1);
  });
});
