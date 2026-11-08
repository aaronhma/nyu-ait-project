"use client";

import { useActionState, useState } from "react";
import { createWatchlist, deleteWatchlist, renameWatchlist, type FormState } from "@/app/watchlists/actions";
import { MAX_NAME, slugify } from "@/lib/watchlists/slug";

const field =
  "w-full min-w-0 rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink outline-none placeholder:text-muted focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2";
// The variants share no color classes, so neither depends on stylesheet order.
const button = `rounded-md border px-3 py-1.5 text-sm ${focus} focus-visible:outline-accent disabled:opacity-50`;
export const plainButton = `${button} border-line text-ink hover:border-accent`;
const redButton = `${button} border-ask text-ask`;
const primaryButton = `rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-ink ${focus} focus-visible:outline-ink disabled:opacity-50`;

export function CreateWatchlist() {
  const [state, action, pending] = useActionState<FormState, FormData>(createWatchlist, null);
  const [name, setName] = useState("");

  return (
    <form action={action} className="grid gap-3">
      <label htmlFor="new-watchlist" className="font-semibold">
        New watchlist
      </label>
      <input
        id="new-watchlist"
        name="name"
        required
        maxLength={MAX_NAME}
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Name, e.g. NBA tonight"
        aria-describedby="new-watchlist-slug"
        className={field}
      />
      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? "Creating" : "Create"}
      </button>
      <p id="new-watchlist-slug" className="text-xs break-all text-muted">
        Name becomes the URL: <span className="num">/watchlists/{slugify(name || "NBA tonight")}</span>
      </p>
      {state?.error && (
        <p role="alert" className="text-sm text-ask">
          {state.error}
        </p>
      )}
    </form>
  );
}

// The page title, which turns into a rename form, next to Delete, which asks once more.
export function WatchlistTitle({ id, name }: { id: string; name: string }) {
  const [renaming, setRenaming] = useState(false);
  const [state, rename, renamePending] = useActionState<FormState, FormData>(renameWatchlist, null);
  const [confirming, setConfirming] = useState(false);
  const [deleted, remove, deleting] = useActionState<FormState, FormData>(deleteWatchlist, null);

  if (renaming) {
    return (
      <form action={rename} className="grid gap-2">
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
            onKeyDown={(event) => event.key === "Escape" && setRenaming(false)}
            className={`${field} max-w-md text-lg font-semibold`}
          />
          <button type="submit" disabled={renamePending} className={plainButton}>
            {renamePending ? "Saving" : "Save"}
          </button>
          <button type="button" className={plainButton} onClick={() => setRenaming(false)}>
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

  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-3xl font-semibold tracking-tight break-words">{name}</h1>
      </div>
      <div className="flex flex-col items-end gap-1">
        <div className="flex gap-2">
          {confirming ? (
            <>
              <form action={remove}>
                <input type="hidden" name="id" value={id} />
                <button type="submit" disabled={deleting} className={redButton}>
                  {deleting ? "Deleting" : "Delete watchlist"}
                </button>
              </form>
              <button type="button" className={plainButton} onClick={() => setConfirming(false)}>
                Keep
              </button>
            </>
          ) : (
            <>
              <button type="button" className={plainButton} onClick={() => setRenaming(true)}>
                Rename
              </button>
              <button type="button" className={redButton} onClick={() => setConfirming(true)}>
                Delete
              </button>
            </>
          )}
        </div>
        {deleted?.error && (
          <p role="alert" className="text-sm text-ask">
            {deleted.error}
          </p>
        )}
      </div>
    </div>
  );
}
