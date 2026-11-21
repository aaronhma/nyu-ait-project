const memory = new Map<string, { at: number; ttl: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

// Answers past their time are let go this often. A search asks under a key of
// its own for each thing typed, and a board is a megabyte or more, so without
// this every board ever searched for would stay in memory.
const SWEEP_EVERY = 10_000;
let swept = Date.now();

// Serves a fresh value from memory, and shares one load between callers that ask at once.
// A value is fresh for `ttlMs`. The live feeds read on a pace of their own, and
// pass `maxAgeMs` to take only one younger than that.
export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, maxAgeMs = ttlMs): Promise<T> {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < Math.min(ttlMs, maxAgeMs)) return Promise.resolve(hit.value as T);

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const promise = load()
    .then((value) => {
      memory.set(key, { at: Date.now(), ttl: ttlMs, value });
      sweep();
      return value;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

function sweep() {
  const now = Date.now();
  if (now - swept < SWEEP_EVERY) return;
  swept = now;
  for (const [key, kept] of memory) {
    if (now - kept.at >= kept.ttl) memory.delete(key);
  }
}

// How long a load that failed is left alone before it is tried again.
const RETRY_AFTER = 60_000;
const failed = new Map<string, number>();

// For what is slow to load and slow to change: a venue's whole catalog. Once
// there is a value, callers get it at once, and one older than `freshMs` is
// loaded again behind them. Until there is one, callers share the first load.
// Null while there is nothing to give: the load failed, and is not due again.
export function lasting<T>(key: string, freshMs: number, load: () => Promise<T>): Promise<T | null> {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < freshMs) return Promise.resolve(hit.value as T);

  const due = Date.now() - (failed.get(key) ?? 0) >= RETRY_AFTER;
  let pending = inflight.get(key) as Promise<T> | undefined;
  if (!pending && due) {
    pending = load()
      .then((value) => {
        // Kept until it is replaced: a stale catalog still finds most things.
        memory.set(key, { at: Date.now(), ttl: Number.POSITIVE_INFINITY, value });
        failed.delete(key);
        return value;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, pending);
    pending.catch(() => failed.set(key, Date.now()));
  }
  if (hit) return Promise.resolve(hit.value as T);
  return pending ? pending.catch(() => null) : Promise.resolve(null);
}
