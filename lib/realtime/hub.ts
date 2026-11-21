import type { Server, Socket } from "socket.io";
import type { Board, Depth, ListedEvent, LiveGame } from "../markets/types";
import { GAME_PACE, nextDelay, PACE } from "./pace";
import {
  parseTopic,
  topicKey,
  type BoardTopic,
  type ClientToServer,
  type DepthTopic,
  type EventTopic,
  type Frame,
  type GameTopic,
  type ServerToClient,
  type SubscribeReply,
  type Topic,
} from "./protocol";
import { diffBoard, diffEvent } from "./quotes";

// The live feeds, over socket.io.
//
// Each topic a browser subscribes to is a room. A room with anyone in it has
// one feed: a loop that reads the venue, works out what changed, and sends
// that to the room. However many browsers watch a market, the venue is asked
// once. The feed stops when the last browser leaves.

// A source answers GONE when the venue lists no such market.
export const GONE = Symbol("gone");
type Gone = typeof GONE;

// Where the feeds read from. `fresh` is false for a feed's first read, which
// may be answered from what a page just loaded, so a new subscriber is not
// kept waiting on the venue.
export type Sources = {
  event: (topic: EventTopic, fresh: boolean) => Promise<ListedEvent | Gone>;
  depth: (topic: DepthTopic, fresh: boolean) => Promise<Depth | Gone>;
  // Null while the venue has nothing to show for the game.
  game: (topic: GameTopic, fresh: boolean) => Promise<LiveGame | null | Gone>;
  board: (topic: BoardTopic, fresh: boolean) => Promise<Board>;
};

export type HubOptions = {
  // The most topics one browser may follow at once, and feeds running in all.
  // Every feed is requests to a venue, so neither is left open-ended.
  maxTopics?: number;
  maxFeeds?: number;
  delay?: typeof nextDelay;
};

type Asks = { count: number; since: number };
export type Io = Server<ClientToServer, ServerToClient, Record<string, never>, { asks?: Asks }>;
type Client = Socket<ClientToServer, ServerToClient, Record<string, never>, { asks?: Asks }>;

// `last` is what everyone in the room has: the whole topic as last sent.
type Following<K, T, V> = { kind: K; topic: T; last: V | null };
type Feed = (
  | Following<"event", EventTopic, ListedEvent>
  | Following<"depth", DepthTopic, Depth>
  | Following<"game", GameTopic, LiveGame>
  | Following<"board", BoardTopic, Board>
) & {
  key: string;
  // When `last` was read from the venue.
  at: string | null;
  timer: ReturnType<typeof setTimeout> | null;
  // Reads that failed in a row, and when the topic last changed: both set the pace.
  failures: number;
  movedAt: number;
  closed: boolean;
};

// A browser's subscribe requests are counted, so one cannot start and stop feeds in a loop.
const ASKS = 60;
const ASKS_WINDOW = 10_000;

export function createHub(io: Io, sources: Sources, options: HubOptions = {}) {
  const maxTopics = options.maxTopics ?? 16;
  const maxFeeds = options.maxFeeds ?? 200;
  const delay = options.delay ?? nextDelay;
  const feeds = new Map<string, Feed>();
  const adapter = io.of("/").adapter;

  function start(topic: Topic) {
    const common = { key: topicKey(topic), at: null, timer: null, failures: 0, movedAt: Date.now(), closed: false };
    let feed: Feed;
    if (topic.kind === "event") feed = { kind: "event", topic, last: null, ...common };
    else if (topic.kind === "depth") feed = { kind: "depth", topic, last: null, ...common };
    else if (topic.kind === "game") feed = { kind: "game", topic, last: null, ...common };
    else feed = { kind: "board", topic, last: null, ...common };
    feeds.set(feed.key, feed);
    void tick(feed, false);
  }

  function stop(feed: Feed) {
    feed.closed = true;
    if (feed.timer) clearTimeout(feed.timer);
    feeds.delete(feed.key);
  }

  // Reads the venue, and returns what changed for the room: null when nothing did.
  async function read(feed: Feed, fresh: boolean): Promise<{ frame: Frame | null; at: string } | Gone> {
    switch (feed.kind) {
      case "event": {
        const next = await sources.event(feed.topic, fresh);
        if (next === GONE) return GONE;
        const frame = diffEvent(feed.last, next);
        feed.last = next;
        return { frame, at: new Date().toISOString() };
      }
      case "depth": {
        const next = await sources.depth(feed.topic, fresh);
        if (next === GONE) return GONE;
        const moved = !feed.last || !sameDepth(feed.last, next);
        feed.last = next;
        return { frame: moved ? next : null, at: next.fetchedAt };
      }
      case "game": {
        const next = await sources.game(feed.topic, fresh);
        if (next === GONE) return GONE;
        // A read that finds no game keeps the last one: the venues' feeds drop out briefly.
        if (!next) return { frame: null, at: new Date().toISOString() };
        const moved = JSON.stringify(feed.last) !== JSON.stringify(next);
        feed.last = next;
        return { frame: moved ? next : null, at: new Date().toISOString() };
      }
      case "board": {
        const next = await sources.board(feed.topic, fresh);
        const frame = diffBoard(feed.last, next);
        feed.last = next;
        return { frame, at: next.fetchedAt };
      }
    }
  }

  async function tick(feed: Feed, fresh: boolean) {
    feed.timer = null;
    try {
      const result = await read(feed, fresh);
      // The room emptied while the venue was answering.
      if (feed.closed) return;
      if (result === GONE) {
        io.to(feed.key).emit("closed", feed.key);
        stop(feed);
        io.in(feed.key).socketsLeave(feed.key);
        return;
      }
      feed.failures = 0;
      feed.at = result.at;
      if (result.frame) {
        feed.movedAt = Date.now();
        io.to(feed.key).emit("update", feed.key, result.frame, result.at);
      } else {
        io.to(feed.key).emit("beat", feed.key, result.at);
      }
    } catch {
      if (feed.closed) return;
      feed.failures += 1;
      io.to(feed.key).emit("stale", feed.key);
    }
    feed.timer = setTimeout(
      () => void tick(feed, true),
      delay(paceOf(feed), feed.failures, Date.now() - feed.movedAt),
    );
  }

  function subscribe(socket: Client, raw: unknown, reply: unknown) {
    const answer = typeof reply === "function" ? (reply as (result: SubscribeReply) => void) : () => {};
    if (!allowed(socket)) return answer({ ok: false, error: "Too many requests." });
    const topic = parseTopic(raw);
    if (!topic) return answer({ ok: false, error: "Unknown topic." });
    const key = topicKey(topic);

    // Its own room aside, a socket's rooms are the topics it follows.
    if (!socket.rooms.has(key) && socket.rooms.size > maxTopics) {
      return answer({ ok: false, error: "Too many subscriptions." });
    }
    const feed = feeds.get(key);
    if (!feed && feeds.size >= maxFeeds) return answer({ ok: false, error: "The live feed is full." });

    void socket.join(key);
    answer({ ok: true, key });
    // A new feed sends the whole topic to the room after its first read.
    if (!feed) return start(topic);
    // A running one has sent it to everyone already there. This browser is
    // sent the same, so the changes that follow apply to what it has.
    const whole = wholeOf(feed);
    if (whole && feed.at) socket.emit("update", key, whole, feed.at);
  }

  function allowed(socket: Client) {
    const now = Date.now();
    const asks = socket.data.asks && now - socket.data.asks.since < ASKS_WINDOW ? socket.data.asks : { count: 0, since: now };
    asks.count += 1;
    socket.data.asks = asks;
    return asks.count <= ASKS;
  }

  function wire(socket: Client) {
    socket.on("subscribe", (raw, reply) => subscribe(socket, raw, reply));
    socket.on("unsubscribe", (key) => {
      if (typeof key === "string" && feeds.has(key)) void socket.leave(key);
    });
    socket.emit("ready");
  }

  // The adapter says when a room's last socket has left, by unsubscribing or
  // by disconnecting.
  function onRoomEmpty(room: string) {
    const feed = feeds.get(room);
    if (feed) stop(feed);
  }

  io.on("connection", wire);
  adapter.on("delete-room", onRoomEmpty);
  // Browsers that connected before the hub was listening.
  for (const socket of io.of("/").sockets.values()) wire(socket);

  return {
    // The topics being followed, for tests.
    topics: () => [...feeds.keys()],
    close() {
      io.off("connection", wire);
      adapter.off("delete-room", onRoomEmpty);
      for (const socket of io.of("/").sockets.values()) {
        socket.removeAllListeners("subscribe");
        socket.removeAllListeners("unsubscribe");
      }
      for (const feed of [...feeds.values()]) stop(feed);
    },
  };
}

export type Hub = ReturnType<typeof createHub>;

// The whole topic, as an update for a browser that has none of it.
function wholeOf(feed: Feed): Frame | null {
  if (!feed.last) return null;
  if (feed.kind === "event") return { type: "event", event: feed.last };
  if (feed.kind === "board") return { type: "board", board: feed.last };
  return feed.last;
}

function paceOf(feed: Feed) {
  return feed.kind === "game" ? GAME_PACE[feed.last?.phase ?? "live"] : PACE[feed.kind];
}

// The same book and tape, whenever they were read.
function sameDepth(left: Depth, right: Depth) {
  return JSON.stringify([left.book, left.trades]) === JSON.stringify([right.book, right.trades]);
}
