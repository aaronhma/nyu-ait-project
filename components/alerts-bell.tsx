"use client";

import { ArrowRight, Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { AlertItem } from "@/components/alert-item";
import { useAlertBook } from "@/components/alerts-provider";
import { Bone } from "@/components/skeleton";
import { countUnseen, headlineAlerts, lastTriggered } from "@/lib/alerts/model";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

// The nav bar's bell. It counts the alerts that have gone off since it was
// last opened, and opens a list of them over the ones still waiting.
export function AlertsBell() {
  const { rows, stale, watch } = useAlertBook();
  const [open, setOpen] = useState(false);
  const seen = useSyncExternalStore(watchSeen, readSeen, () => 0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const listed = rows && headlineAlerts(rows);
  const latest = rows ? lastTriggered(rows) : 0;
  const unseen = rows ? countUnseen(rows, seen) : 0;

  // Everything listed while the bell is open has been seen, including an
  // alert that goes off meanwhile.
  useEffect(() => {
    if (open) markSeen(latest);
  }, [open, latest]);

  // The list shows live prices, so they are checked as often as on the alerts page.
  useEffect(() => (open ? watch() : undefined), [open, watch]);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => {
        // Tabbing past the end of the list closes it. A click elsewhere is
        // handled above, since Safari does not move focus to a clicked button.
        const next = event.relatedTarget as Node | null;
        if (next && !event.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={`relative grid size-9 place-items-center rounded-md text-muted hover:bg-canvas hover:text-ink aria-expanded:bg-canvas aria-expanded:text-ink ${ring}`}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell aria-hidden className="size-5" />
        <span className="sr-only">
          Alerts
          {unseen > 0 && `, ${unseen} new`}
        </span>
        {unseen > 0 && (
          // Ringed in the bar's color, so it reads as sitting on the bell.
          <span
            aria-hidden
            className="absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-notice px-1 text-[0.625rem] leading-none font-semibold text-paper ring-2 ring-paper"
          >
            {unseen > 9 ? "9+" : unseen}
          </span>
        )}
      </button>

      {open && (
        // Under the bell where there is room. A phone's bell sits too far
        // left for that, so there the list spans the window under the bar.
        <section
          id={panelId}
          aria-labelledby={`${panelId}-title`}
          className="z-20 flex max-h-[min(32rem,calc(100dvh-var(--nav-height)-1rem))] flex-col rounded-md border border-line bg-paper shadow-lg max-sm:fixed max-sm:inset-x-2 max-sm:top-[calc(var(--nav-height)+0.25rem)] sm:absolute sm:right-0 sm:mt-2 sm:w-96"
        >
          <header className="flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-2">
            <h2 id={`${panelId}-title`} className="font-semibold">
              Alerts
            </h2>
            <Link
              href="/alerts"
              onClick={() => setOpen(false)}
              className={`group inline-flex shrink-0 items-center gap-1 rounded-sm text-sm font-medium text-accent hover:underline ${ring}`}
            >
              Manage
              <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </header>

          {listed == null ? (
            stale ? (
              <p role="alert" className="px-4 py-6 text-sm text-muted">
                Your alerts did not load. Trying again.
              </p>
            ) : (
              <div role="status" className="grid gap-2 p-3">
                <span className="sr-only">Loading your alerts</span>
                <Bone className="h-[3.75rem]" />
                <Bone className="h-[3.75rem]" />
              </div>
            )
          ) : listed.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted">
              No alerts waiting.{" "}
              <Link
                href="/alerts"
                onClick={() => setOpen(false)}
                className={`rounded-sm text-ink underline-offset-4 hover:underline ${ring}`}
              >
                Set one
              </Link>{" "}
              to hear when a market crosses your price.
            </p>
          ) : (
            // One column no wider than the list, so it never scrolls sideways.
            // It scrolls down only once the alerts outgrow the window.
            <ul className="grid grid-cols-1 gap-2 overflow-x-hidden overflow-y-auto overscroll-contain p-3">
              {listed.map((alert) => (
                <AlertItem key={alert.id} alert={alert} onOpen={() => setOpen(false)} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

// How far the reader has seen: when the latest alert they were shown went
// off. It is kept in this browser, so the count survives a reload and clears
// in every tab at once.
const SEEN_KEY = "polytrading.alerts-seen";
const listeners = new Set<() => void>();
// Storage can be blocked (private mode). The count then clears until a reload.
let remembered = 0;

function readSeen() {
  try {
    return Math.max(remembered, Number(localStorage.getItem(SEEN_KEY)) || 0);
  } catch {
    return remembered;
  }
}

function markSeen(time: number) {
  if (time <= readSeen()) return;
  remembered = time;
  try {
    localStorage.setItem(SEEN_KEY, String(time));
  } catch {
    // Remembered above instead.
  }
  for (const changed of listeners) changed();
}

function watchSeen(onChange: () => void) {
  listeners.add(onChange);
  // Another tab opened its bell.
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
