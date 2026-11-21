import { isEventId, isPlatform, parseBoardQuery } from "../markets/query";
import type { BoardQuery, Depth, LiveGame, Platform } from "../markets/types";
import type { BoardChange, EventChange } from "./quotes";

// What the server and a browser say to each other over socket.io.
//
// A browser subscribes to topics. Each topic is a room on the server, fed by
// one loop that reads the venue however many browsers are in it. The server
// sends the whole of a topic to a browser as it joins, and after that only
// what changed.

// An event's outcomes and their prices.
export type EventTopic = { kind: "event"; platform: Platform; eventId: string };
// One outcome's order book and trade tape.
export type DepthTopic = { kind: "depth"; platform: Platform; eventId: string; contractId: string };
// The game an event is about: its score, plays and box score.
export type GameTopic = { kind: "game"; platform: Platform; eventId: string };
// The markets board for one set of filters. How the page draws it is not part of the data.
export type BoardTopic = { kind: "board"; query: Omit<BoardQuery, "view"> };

export type Topic = EventTopic | DepthTopic | GameTopic | BoardTopic;
export type Kind = Topic["kind"];

// What an update carries, by the kind of topic. Events and boards send
// changes to apply to what the browser has; books and games are sent whole.
export type Frames = { event: EventChange; depth: Depth; game: LiveGame; board: BoardChange };
export type Frame = Frames[Kind];

export type SubscribeReply = { ok: true; key: string } | { ok: false; error: string };

export type ClientToServer = {
  // Answered with the topic's key. The whole topic follows as an update, at
  // once if the server is already following it.
  subscribe: (topic: Topic, reply: (result: SubscribeReply) => void) => void;
  unsubscribe: (key: string) => void;
};

export type ServerToClient = {
  // The server is listening: time to subscribe, or to subscribe again.
  ready: () => void;
  // A topic changed. `at` is when the server read it from the venue.
  update: (key: string, frame: Frame, at: string) => void;
  // The server read the venue again at `at`, and nothing had moved.
  beat: (key: string, at: string) => void;
  // The venue did not answer. The last update still stands.
  stale: (key: string) => void;
  // The venue lists no such market, so there is nothing to follow.
  closed: (key: string) => void;
};

// A venue's own id for an outcome: a Kalshi ticker, a Polymarket US slug.
// Whether the event lists it is checked when the feed first reads the event.
const CONTRACT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/;

// A topic's room on the server, and what its updates are addressed by.
export function topicKey(topic: Topic) {
  if (topic.kind === "board") {
    const { venue, category, sort, page, q } = topic.query;
    return `board:${venue}:${category}:${sort}:${page}:${q.toLowerCase()}`;
  }
  const event = `${topic.kind}:${topic.platform}:${topic.eventId}`;
  return topic.kind === "depth" ? `${event}:${topic.contractId}` : event;
}

// A topic from whatever a browser sent, or null. Both sides pass their topics
// through here, so they always agree on its key.
export function parseTopic(raw: unknown): Topic | null {
  if (!raw || typeof raw !== "object") return null;
  const { kind, platform, eventId, contractId, query } = raw as Record<string, unknown>;

  if (kind === "board") {
    if (!query || typeof query !== "object") return null;
    const { q, venue, category, sort, page } = query as Record<string, unknown>;
    const parsed = parseBoardQuery({
      q: text(q),
      venue: text(venue),
      category: text(category),
      sort: text(sort),
      page: typeof page === "number" ? String(page) : text(page),
    });
    return {
      kind,
      query: { q: parsed.q, venue: parsed.venue, category: parsed.category, sort: parsed.sort, page: parsed.page },
    };
  }

  if (typeof platform !== "string" || typeof eventId !== "string") return null;
  if (!isPlatform(platform) || !isEventId(platform, eventId)) return null;
  if (kind === "event" || kind === "game") return { kind, platform, eventId };
  if (kind === "depth" && typeof contractId === "string" && CONTRACT_ID.test(contractId)) {
    return { kind, platform, eventId, contractId };
  }
  return null;
}

function text(value: unknown) {
  return typeof value === "string" ? value : null;
}
