// Polytrading's server: Next.js and socket.io on one port.
//
// `next dev` and `next start` cannot hold a socket open to each browser, so
// this starts Next.js itself and puts a socket.io server on the same HTTP
// server. It is plain JavaScript, run by Node as it is: Next.js does not
// compile this file. All it does is make the two servers. What the sockets
// carry is in lib/realtime, started from instrumentation.ts.

import { createServer } from "node:http";
import next from "next";
import { Server } from "socket.io";

const dev = process.env.NODE_ENV !== "production";
const port = Number.parseInt(process.env.PORT ?? "3000", 10);

// Next.js asks for the HTTP server so its own development socket (hot reload)
// shares it. With a proxy.ts in the app, it needs the host and port too.
const server = createServer();
const app = next({ dev, hostname: "localhost", port, httpServer: server });
const handle = app.getRequestHandler();

server.on("request", (request, response) => {
  handle(request, response).catch((error) => {
    console.error(error);
    if (!response.headersSent) response.statusCode = 500;
    response.end();
  });
});

const refused = new Set();

// Made after Next.js has its request listener: socket.io takes the requests
// under /socket.io and passes every other one on to the listeners before it.
const io = new Server(server, {
  // Browsers only ever send a small subscription.
  maxHttpBufferSize: 16 * 1024,
  // A board or a box score is mostly repeated text, and compresses well.
  perMessageDeflate: { threshold: 2048 },
  // Only pages this server sent may connect: a WebSocket is not held to the
  // same-origin rule, so another site could otherwise use this one's feeds.
  // A request with no Origin did not come from a page.
  allowRequest(request, decide) {
    const { origin, host } = request.headers;
    const forwarded = request.headers["x-forwarded-host"];
    const ours = origin == null || [host, forwarded].some((name) => name && sameHost(origin, String(name)));
    // Said once for each origin: if this ever names the site's own address, a
    // proxy in front of the server is rewriting the Host header.
    if (!ours && refused.size < 50 && !refused.has(origin)) {
      refused.add(origin);
      console.warn(`socket.io: refused a connection from ${origin}`);
    }
    decide(null, ours);
  },
});

server.on("error", (error) => {
  if (error.code !== "EADDRINUSE") throw error;
  console.error(`Port ${port} is already in use. Stop what is running there, or start with PORT=<another port>.`);
  process.exit(1);
});

function sameHost(origin, host) {
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

// lib/realtime/start.ts picks the socket.io server up from here, under the
// same key, when Next.js starts below.
globalThis[Symbol.for("polytrading.io")] = io;

await app.prepare();

server.listen(port, () => {
  console.log(`> Polytrading on http://localhost:${port} (${dev ? "development" : "production"}), live data over socket.io`);
});
