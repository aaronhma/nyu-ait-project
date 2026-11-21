import { io, type Socket } from "socket.io-client";
import {
  parseTopic,
  topicKey,
  type ClientToServer,
  type Frame,
  type Frames,
  type Kind,
  type ServerToClient,
  type Topic,
} from "./protocol";

// The browser's end of the live feeds: one socket.io connection for the tab,
// shared by everything on the page that follows a topic.

export type Listener<K extends Kind> = {
  // The topic changed. `at` is when the server read it from the venue.
  update: (frame: Frames[K], at: string) => void;
  // The server read the venue again at `at`, and nothing had moved.
  beat?: (at: string) => void;
  // Whether the venue has stopped answering the server.
  stale: (stale: boolean) => void;
};

type Follower = {
  update: (frame: Frame, at: string) => void;
  beat?: (at: string) => void;
  stale: (stale: boolean) => void;
  // Starts the follower's own refreshing, and returns how to stop it.
  fallback: () => () => void;
  stop: (() => void) | null;
};

type Entry = {
  key: string;
  topic: Topic;
  followers: Set<Follower>;
  // The server is sending this topic, so nobody needs to ask for it.
  live: boolean;
  grace?: number;
  release?: number;
};

// How long a subscription may take to send something before the fallback starts.
const GRACE = 2_500;
// A topic nobody follows stays subscribed this long. An effect that runs
// again leaves and rejoins in the same moment, and should not restart a feed.
const LINGER = 300;
// A hidden tab keeps its feeds this long, then lets the server stop them.
const HIDDEN_FOR = 15_000;
// The connection closes after this long with nothing followed.
const IDLE_FOR = 30_000;

const entries = new Map<string, Entry>();
let socket: Socket<ServerToClient, ClientToServer> | null = null;
// The server has said it is listening, on this connection.
let ready = false;
let away: number | undefined;
let idle: number | undefined;

// Follows a topic for as long as the returned function is not called.
//
// `fallback` is how the caller kept itself fresh before there was a socket: a
// poll, usually. It runs whenever the socket is not delivering the topic
// (while connecting, if the connection drops, or under a server with no
// socket.io at all) and stops as soon as the socket takes over. So a page
// works the same either way, only slower without it.
export function follow<K extends Kind>(
  topic: Extract<Topic, { kind: K }>,
  listener: Listener<K>,
  fallback: () => () => void,
): () => void {
  // The layout marks the page when the server it came from has live feeds.
  const parsed = document.documentElement.dataset.realtime === "on" ? parseTopic(topic) : null;
  if (!parsed) return fallback();

  const key = topicKey(parsed);
  const entry = entries.get(key) ?? { key, topic: parsed, followers: new Set<Follower>(), live: false };
  entries.set(key, entry);
  window.clearTimeout(entry.release);
  window.clearTimeout(idle);

  // The entry's key says which kind of frame its updates carry.
  const follower: Follower = { ...(listener as Listener<Kind>), fallback, stop: null } as Follower;
  entry.followers.add(follower);

  connect();
  // Asked even if the topic is already subscribed: the server answers with the
  // whole of it, and this follower has none.
  if (ready) ask(entry);
  else cover(entry);

  return () => {
    entry.followers.delete(follower);
    follower.stop?.();
    follower.stop = null;
    if (entry.followers.size === 0) entry.release = window.setTimeout(() => release(entry), LINGER);
  };
}

function connect() {
  if (socket) {
    // Closed by hand below, while hidden or idle. A connection that dropped reconnects by itself.
    if (socket.disconnected && !socket.active && !document.hidden) socket.connect();
    return;
  }
  // Straight to a WebSocket, falling back to long polling where one cannot be opened.
  socket = io({ transports: ["websocket", "polling"], tryAllTransports: true });

  socket.on("ready", () => {
    ready = true;
    for (const entry of entries.values()) ask(entry);
  });
  socket.on("disconnect", () => {
    ready = false;
    for (const entry of entries.values()) drop(entry);
  });
  socket.on("update", (key, frame, at) => {
    for (const follower of arrived(key)) {
      follower.stale(false);
      follower.update(frame, at);
    }
  });
  socket.on("beat", (key, at) => {
    for (const follower of arrived(key)) {
      follower.stale(false);
      follower.beat?.(at);
    }
  });
  socket.on("stale", (key) => {
    for (const follower of arrived(key)) follower.stale(true);
  });
  socket.on("closed", (key) => {
    const entry = entries.get(key);
    if (entry) drop(entry);
  });

  document.addEventListener("visibilitychange", seen);
  // A tab opened in the background is hidden from the start.
  if (document.hidden) seen();
}

// The tab was hidden or shown. Hidden for long enough, it closes its
// connection, so the server stops reading venues for a page nobody is
// looking at. Shown again, it reconnects and is sent each topic whole.
function seen() {
  window.clearTimeout(away);
  if (document.hidden) away = window.setTimeout(() => socket?.disconnect(), HIDDEN_FOR);
  else if (entries.size > 0) connect();
}

function ask(entry: Entry) {
  if (!socket || !ready) return;
  window.clearTimeout(entry.grace);
  if (!entry.live) entry.grace = window.setTimeout(() => cover(entry), GRACE);
  socket.emit("subscribe", entry.topic, (result) => {
    if (!result.ok) drop(entry);
  });
}

// Something arrived for a topic, so the server has it: its followers stop
// asking for themselves.
function arrived(key: string) {
  const entry = entries.get(key);
  if (!entry) return [];
  if (!entry.live) {
    entry.live = true;
    window.clearTimeout(entry.grace);
    for (const follower of entry.followers) {
      follower.stop?.();
      follower.stop = null;
    }
  }
  return [...entry.followers];
}

// The server is not sending this topic, or no longer.
function drop(entry: Entry) {
  entry.live = false;
  window.clearTimeout(entry.grace);
  cover(entry);
}

function cover(entry: Entry) {
  for (const follower of entry.followers) follower.stop ??= follower.fallback();
}

function release(entry: Entry) {
  if (entry.followers.size > 0) return;
  window.clearTimeout(entry.grace);
  entries.delete(entry.key);
  if (ready) socket?.emit("unsubscribe", entry.key);
  if (entries.size === 0) {
    idle = window.setTimeout(() => {
      if (entries.size === 0) socket?.disconnect();
    }, IDLE_FOR);
  }
}
