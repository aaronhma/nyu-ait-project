"use client";

import { ArrowRight, BellRing, X } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useOddsFormat } from "@/components/odds";
import { alertName, CONDITION_TEXT, sortAlerts, type AlertBook, type AlertRequest, type AlertRow } from "@/lib/alerts/model";
import { formatOdds, limitUnit } from "@/lib/markets/format";

// How often alerts are checked: while one is waiting or a page is showing
// them, and otherwise (or with the tab in the background).
const FAST = 10_000;
const SLOW = 60_000;
const MAX_TOASTS = 3;
const UNREACHABLE = "Could not reach the server. Try again.";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

type Book = { rows: AlertRow[]; at: string };
export type NewAlert = Omit<AlertRequest, "note"> & { note: string };
// What changes when an alert is edited: its market stays.
export type AlertChange = Pick<NewAlert, "condition" | "price" | "note">;

type Alerts = {
  book: Book | null;
  stale: boolean;
  adopt: (book: AlertBook) => void;
  watch: () => () => void;
  // Each resolves to what went wrong, or null.
  create: (alert: NewAlert) => Promise<string | null>;
  update: (id: string, change: AlertChange) => Promise<string | null>;
  remove: (id: string) => Promise<string | null>;
};

const AlertsContext = createContext<Alerts>({
  book: null,
  stale: false,
  adopt: () => {},
  watch: () => () => {},
  create: async () => UNREACHABLE,
  update: async () => UNREACHABLE,
  remove: async () => UNREACHABLE,
});

// Keeps the signed-in user's alerts current on every page, and shows a toast
// when one triggers. The server checks alerts whenever it loads them, so this
// polling is also what makes them go off.
export function AlertsProvider({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const [book, setBook] = useState<Book | null>(null);
  const [stale, setStale] = useState(false);
  const [toasts, setToasts] = useState<AlertRow[]>([]);
  // The same book, readable from callbacks without waiting for a render.
  const latest = useRef<Book | null>(null);
  // When the last load arrived, by this browser's clock.
  const loadedAt = useRef(0);
  const announced = useRef(new Set<string>());
  const watchers = useRef(0);
  const polling = useRef(false);
  const on = useRef(false);

  const commit = useCallback((next: Book) => {
    latest.current = next;
    setBook(next);
  }, []);

  const adopt = useCallback(
    ({ rows, fired, fetchedAt }: AlertBook) => {
      const previous = latest.current;
      // A slow response can land after a newer one.
      if (previous && previous.at > fetchedAt) return;
      loadedAt.current = Date.now();
      // Triggered by this load, or by another tab since this one last looked.
      const wasWaiting = new Set(previous?.rows.filter((row) => row.status === "active").map((row) => row.id));
      const fresh = rows.filter(
        (row) =>
          row.status === "triggered" &&
          (fired.includes(row.id) || wasWaiting.has(row.id)) &&
          !announced.current.has(row.id),
      );
      for (const row of fresh) announced.current.add(row.id);
      commit({ rows, at: fetchedAt });
      if (fresh.length > 0) setToasts((shown) => [...shown, ...fresh].slice(-MAX_TOASTS));
    },
    [commit],
  );

  const poll = useCallback(async () => {
    if (polling.current) return;
    polling.current = true;
    try {
      const response = await fetch("/api/alerts", { cache: "no-store" });
      if (!response.ok) throw new Error("refresh");
      const loaded = (await response.json()) as AlertBook;
      if (!on.current) return;
      adopt(loaded);
      setStale(false);
    } catch {
      if (on.current) setStale(true);
    } finally {
      polling.current = false;
    }
  }, [adopt]);

  useEffect(() => {
    if (!signedIn) return;
    on.current = true;

    function due() {
      const elapsed = Date.now() - loadedAt.current;
      // Until the first load, assume an alert is waiting.
      const waiting = latest.current?.rows.some((row) => row.status === "active") ?? true;
      if (document.hidden) return waiting && elapsed >= SLOW;
      return elapsed >= (waiting || watchers.current > 0 ? FAST : SLOW) - 1_000;
    }
    function check() {
      if (due()) void poll();
    }

    // A page that came with its alerts has already handed them over.
    if (!latest.current) void poll();
    const id = window.setInterval(check, FAST);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", check);
      // Signed out: forget this user's alerts.
      on.current = false;
      latest.current = null;
      loadedAt.current = 0;
      announced.current.clear();
      setBook(null);
      setToasts([]);
      setStale(false);
    };
  }, [signedIn, poll]);

  const watch = useCallback(() => {
    watchers.current += 1;
    return () => {
      watchers.current -= 1;
    };
  }, []);

  const create = useCallback(
    async (alert: NewAlert) => {
      const { ok, body } = await send<{ alert: AlertRow; at: string }>("/api/alerts", "POST", alert);
      if (!ok || !body?.alert || !body.at) return body?.error ?? UNREACHABLE;
      const current = latest.current;
      if (current) commit({ rows: sortAlerts([body.alert, ...current.rows]), at: later(current.at, body.at) });
      else void poll();
      return null;
    },
    [commit, poll],
  );

  const update = useCallback(
    async (id: string, change: AlertChange) => {
      const { ok, body } = await send<{ alert: AlertRow; at: string }>(`/api/alerts/${id}`, "PATCH", change);
      const changed = body?.alert;
      if (!ok || !changed || !body?.at) {
        void poll(); // show what is really saved: it may have gone off meanwhile
        return body?.error ?? UNREACHABLE;
      }
      const current = latest.current;
      if (current) {
        commit({
          rows: sortAlerts(current.rows.map((row) => (row.id === id ? changed : row))),
          at: later(current.at, body.at),
        });
      } else void poll();
      return null;
    },
    [commit, poll],
  );

  const remove = useCallback(
    async (id: string) => {
      const { ok, body } = await send<{ at: string }>(`/api/alerts/${id}`, "DELETE");
      if (!ok || !body?.at) {
        void poll(); // show what is really saved
        return body?.error ?? UNREACHABLE;
      }
      const current = latest.current;
      if (current) commit({ rows: current.rows.filter((row) => row.id !== id), at: later(current.at, body.at) });
      setToasts((shown) => shown.filter((row) => row.id !== id));
      return null;
    },
    [commit, poll],
  );

  const value = useMemo(
    () => ({ book, stale, adopt, watch, create, update, remove }),
    [book, stale, adopt, watch, create, update, remove],
  );

  return (
    <AlertsContext value={value}>
      {children}
      {signedIn && (
        <Toasts rows={toasts} onDismiss={(id) => setToasts((shown) => shown.filter((row) => row.id !== id))} />
      )}
    </AlertsContext>
  );
}

// A page's alerts: the ones the server rendered it with, until a fresher load
// arrives. Showing them keeps their prices fresh, even with none waiting.
export function useAlerts(initial: AlertBook) {
  const { book, stale, adopt, watch, create, update, remove } = useContext(AlertsContext);
  useEffect(() => adopt(initial), [adopt, initial]);
  useEffect(() => watch(), [watch]);
  const current = book && book.at >= initial.fetchedAt ? book : { rows: initial.rows, at: initial.fetchedAt };
  return { rows: current.rows, at: current.at, stale, create, update, remove };
}

// The alerts as last loaded, for the nav bar's bell, which comes with none of
// its own. `rows` is null until the first load. Calling `watch` while they
// are on screen keeps their prices fresh.
export function useAlertBook() {
  const { book, stale, watch } = useContext(AlertsContext);
  return { rows: book?.rows ?? null, stale, watch };
}

// Formats an alert's level, and the price it is compared with. Like limit
// prices, they read in cents or percent, never decimal odds, where "rises
// above 1.54" would mean the price fell.
export function useLevel() {
  const { format } = useOddsFormat();
  return (price: number | null) => formatOdds(price, limitUnit(format));
}

function Toasts({ rows, onDismiss }: { rows: AlertRow[]; onDismiss: (id: string) => void }) {
  const level = useLevel();
  return (
    // Always in the page, so screen readers announce a toast when one is added.
    // It stays until dismissed: an alert is for someone who was not watching.
    <div
      role="status"
      className="pointer-events-none fixed top-[calc(var(--nav-height)+0.75rem)] right-4 left-4 z-40 flex flex-col items-end gap-2 sm:left-auto sm:w-96"
    >
      {rows.map((row) => {
        const now = row.triggeredPrice ?? row.now;
        return (
          <div
            key={row.id}
            className="pointer-events-auto w-full rounded-md border border-notice/50 bg-notice-paper py-3 pr-2 pl-4 text-sm text-ink shadow-lg transition-[opacity,translate] duration-300 starting:-translate-y-2 starting:opacity-0 motion-reduce:transition-none"
          >
            <div className="flex items-center gap-2">
              <BellRing aria-hidden className="size-4 shrink-0 text-notice" />
              <p className="min-w-0 flex-1 font-semibold">Alert triggered</p>
              <Link
                href={row.href}
                onClick={() => onDismiss(row.id)}
                className={`group inline-flex shrink-0 items-center gap-1 rounded-sm font-medium text-accent hover:underline ${ring}`}
              >
                View
                <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <button
                type="button"
                onClick={() => onDismiss(row.id)}
                className={`grid size-7 shrink-0 place-items-center rounded-md text-muted hover:text-ink ${ring}`}
              >
                <X aria-hidden className="size-4" />
                <span className="sr-only">Dismiss</span>
              </button>
            </div>
            <p className="mt-1 line-clamp-3 pr-2">
              {alertName(row)} {CONDITION_TEXT[row.condition].did} <span className="num">{level(row.price)}</span>
              {now != null && (
                <>
                  {" "}
                  (now <span className="num">{level(now)}</span>)
                </>
              )}
            </p>
            {row.note && <p className="mt-1 line-clamp-2 pr-2 text-muted italic">“{row.note}”</p>}
          </div>
        );
      })}
    </div>
  );
}

function later(left: string, right: string) {
  return left > right ? left : right;
}

// Sends a JSON request and returns the parsed body, with whether it succeeded.
async function send<T>(url: string, method: string, payload?: unknown) {
  const response = await fetch(url, {
    method,
    headers: payload === undefined ? undefined : { "content-type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  }).catch(() => null);
  const body = (await response?.json().catch(() => null)) as (Partial<T> & { error?: string }) | null;
  return { ok: response?.ok ?? false, body };
}
