// Runs once as the Next.js server starts. The live feeds are started from
// here, not from server.mjs, so they are compiled with the app and read the
// venues through the same loaders its pages do.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startRealtime } = await import("@/lib/realtime/start");
  startRealtime();
}
