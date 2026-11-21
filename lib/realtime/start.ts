import "server-only";

import { createHub, type Hub, type Io } from "./hub";
import { sources } from "./sources";

// server.mjs makes the socket.io server before Next.js starts, and leaves it
// under this key. The key is spelled out there too: that file is not compiled
// with the app, so it cannot import this one.
const IO = Symbol.for("polytrading.io");
const HUB = Symbol.for("polytrading.hub");

type Shared = { [IO]?: Io; [HUB]?: Hub };

// Starts the live feeds on the socket.io server, as Next.js starts. Under
// plain `next dev` or `next start` there is no socket.io server: nothing
// starts, and the pages refresh by asking, as they did before.
//
// Next.js runs this once, and not again when code changes in development. So
// a change to the feeds' own code (the hub, its sources, its pace) shows after
// the dev server is restarted. Pages and components reload as usual.
export function startRealtime() {
  const shared = globalThis as Shared;
  const io = shared[IO];
  if (!io || shared[HUB]) return;
  shared[HUB] = createHub(io, sources);
}

// Whether pages should connect. Read as each page is rendered.
export function realtimeEnabled() {
  return (globalThis as Shared)[HUB] != null;
}
