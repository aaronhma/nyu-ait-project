"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { createWatchlist, deleteWatchlist, renameWatchlist, type FormState } from "@/app/watchlists/actions";
import { MAX_NAME, slugify } from "@/lib/watchlists/slug";
import type { WatchlistSummary } from "@/lib/watchlists/store";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const field = `h-9 w-full min-w-0 rounded-md border border-line bg-paper px-3 text-sm text-ink outline-none placeholder:text-muted/80 focus-visible:border-accent ${ring}`;
// The variants share no color classes, so neither depends on stylesheet order.
const button = `h-9 shrink-0 rounded-md px-3.5 text-sm font-medium whitespace-nowrap disabled:opacity-50`;
const plainButton = `${button} border border-line bg-paper text-ink hover:border-muted ${ring}`;
const primaryButton = `${button} bg-accent text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink`;
const redButton = `${button} bg-ask-fill text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink`;

// The user's watchlists as tabs, like the categories over the markets board,
// with a tab at the end that opens the form for a new one.
export function WatchlistTabs({ lists, activeId }: { lists: WatchlistSummary[]; activeId: string | null }) {
  const [creating, setCreating] = useState(false);
  const stripRef = useRef<HTMLUListElement>(null);

  // A new watchlist opens as soon as it is made, which is the form's job done.
  // With many watchlists the open one's tab is brought into view, sideways only.
  useEffect(() => {
    setCreating(false);
    const strip = stripRef.current;
    const tab = strip?.querySelector<HTMLElement>("[aria-current='page']");
    if (!strip || !tab) return;
    const offset = tab.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    strip.scrollLeft += offset - (strip.clientWidth - tab.offsetWidth) / 2;
  }, [activeId]);

  return (
    <>
      <nav aria-label="Watchlists" className="mt-5 border-b border-line">
        <ul ref={stripRef} className="-mb-px flex gap-6 overflow-x-auto [scrollbar-width:none]">
          {lists.map((list) => {
            const active = list.id === activeId;
            // The two states share no color classes, so neither depends on stylesheet order.
            return (
              <li key={list.id} className="shrink-0">
                <Link
                  href={`/watchlists/${list.slug}`}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-1.5 border-b-2 pt-1 pb-2.5 text-sm whitespace-nowrap ${ring} ${
                    active ? "border-ink font-medium text-ink" : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  <span className="max-w-56 truncate">{list.name}</span>
                  <span className="num text-xs font-normal text-muted">{list.count}</span>
                </Link>
              </li>
            );
          })}
          <li className="shrink-0">
            <button
              type="button"
              aria-expanded={creating}
              onClick={() => setCreating((open) => !open)}
              className={`flex items-center gap-1 border-b-2 border-transparent pt-1 pb-2.5 text-sm font-medium whitespace-nowrap text-accent ${ring}`}
            >
              <Plus aria-hidden className="size-4" />
              New watchlist
            </button>
          </li>
        </ul>
      </nav>
      {creating && (
        <div className="mt-4 rounded-lg border border-line bg-paper p-4">
          <CreateWatchlist autoFocus onCancel={() => setCreating(false)} />
        </div>
      )}
    </>
  );
}

// Names a new watchlist, and shows the address it will get.
export function CreateWatchlist({
  autoFocus = false,
  centered = false,
  onCancel,
}: {
  autoFocus?: boolean;
  // For the page with no watchlists yet, where the form sits mid-page.
  centered?: boolean;
  onCancel?: () => void;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(createWatchlist, null);
  const [name, setName] = useState("");

  return (
    <form action={action} className={`grid gap-2 ${centered ? "justify-items-center" : ""}`}>
      <label htmlFor="new-watchlist" className="sr-only">
        Name for the new watchlist
      </label>
      <div className={`flex w-full flex-wrap items-center gap-2 ${centered ? "max-w-md justify-center" : ""}`}>
        <input
          id="new-watchlist"
          name="name"
          required
          maxLength={MAX_NAME}
          value={name}
          autoFocus={autoFocus}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && onCancel?.()}
          placeholder="Name it, like NBA tonight"
          aria-describedby="new-watchlist-slug"
          className={`${field} flex-1 basis-56 sm:max-w-sm`}
        />
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Creating" : "Create watchlist"}
        </button>
        {onCancel && (
          <button type="button" className={plainButton} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      <p id="new-watchlist-slug" className="text-xs break-all text-muted">
        It will live at <span className="num text-ink">/watchlists/{slugify(name || "NBA tonight")}</span>
      </p>
      {state?.error && (
        <p role="alert" className="text-sm text-ask">
          {state.error}
        </p>
      )}
    </form>
  );
}

// The open watchlist's name, in a field. Saving moves the page to its new address.
export function RenameWatchlist({ id, name, onCancel }: { id: string; name: string; onCancel: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(renameWatchlist, null);

  return (
    <form
      action={action}
      className="grid gap-2"
      onSubmit={(event) => {
        // The same name again is nothing to save.
        const typed = new FormData(event.currentTarget).get("name");
        if (typeof typed === "string" && typed.trim().replace(/\s+/g, " ") === name) {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <input type="hidden" name="id" value={id} />
      <label htmlFor="rename-watchlist" className="sr-only">
        Watchlist name
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id="rename-watchlist"
          name="name"
          required
          maxLength={MAX_NAME}
          defaultValue={name}
          autoFocus
          autoComplete="off"
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => event.key === "Escape" && onCancel()}
          className={`${field} flex-1 basis-56 font-medium sm:max-w-sm`}
        />
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving" : "Save name"}
        </button>
        <button type="button" className={plainButton} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {state?.error && (
        <p role="alert" className="text-sm text-ask">
          {state.error}
        </p>
      )}
    </form>
  );
}

// Deleting takes the watchlist's markets and notes with it, so it asks once more.
export function DeleteWatchlist({
  id,
  name,
  count,
  onCancel,
}: {
  id: string;
  name: string;
  count: number;
  onCancel: () => void;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(deleteWatchlist, null);
  const holds = count === 0 ? "" : count === 1 ? " and the market on it" : ` and the ${count} markets on it`;

  return (
    <form
      action={action}
      className="grid gap-2 rounded-lg border border-ask/40 bg-ask/5 px-4 py-3"
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
    >
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <p className="min-w-0 text-sm text-ink">
          Delete <span className="font-medium break-words">{name}</span>
          {holds}? This can&apos;t be undone.
        </p>
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className={redButton}>
            {pending ? "Deleting" : "Delete watchlist"}
          </button>
          <button type="button" autoFocus className={plainButton} onClick={onCancel}>
            Keep it
          </button>
        </div>
      </div>
      {state?.error && (
        <p role="alert" className="text-sm text-ask">
          {state.error}
        </p>
      )}
    </form>
  );
}
