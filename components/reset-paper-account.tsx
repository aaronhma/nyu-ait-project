"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { resetPaper } from "@/app/accounts/actions";
import { formatCount } from "@/lib/markets/format";
import type { PaperAccount } from "@/lib/trading/portfolio";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

// Resetting deletes the account's whole history, so it asks first and says
// exactly what goes.
export function ResetPaperAccount({ accountId, counts }: { accountId: string; counts: PaperAccount["counts"] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const losses = [
    [counts.orders, "order", "orders, with their fills"],
    [counts.positions, "open position", "open positions"],
    [counts.notes, "journal note", "journal notes"],
    [counts.settlements, "market payout", "market payouts"],
  ] as const;
  const nothing = losses.every(([count]) => count === 0);

  async function reset() {
    setBusy(true);
    setError(null);
    const result = await resetPaper(accountId).catch(() => ({ error: "Could not reach the server. Try again." }));
    setBusy(false);
    if ("error" in result) return setError(result.error);
    dialog.current?.close();
    setDone(result.message);
    router.refresh();
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setDone(null);
          dialog.current?.showModal();
        }}
        className={`inline-flex h-9 items-center gap-2 rounded-md border border-ask/50 px-3.5 text-sm font-medium text-ask hover:border-ask hover:bg-ask/10 ${ring}`}
      >
        <RotateCcw aria-hidden className="size-4" />
        Reset to $10,000
      </button>
      {done && (
        <p role="status" className="mt-3 text-sm text-bid">
          {done}
        </p>
      )}

      <dialog
        ref={dialog}
        aria-labelledby="reset-title"
        onClose={() => setBusy(false)}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-line bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-[2px]"
      >
        <div className="p-6">
          <h2 id="reset-title" className="text-lg font-semibold">
            Reset your paper account?
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            It starts over with <span className="text-ink">$10,000</span> cash, as if you had just opened it.
          </p>
          {nothing ? (
            <p className="mt-4 text-sm text-muted">There is no trading history to delete.</p>
          ) : (
            <>
              <p className="mt-4 text-sm font-medium">This will permanently delete the following:</p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {losses
                  .filter(([count]) => count > 0)
                  .map(([count, one, many]) => (
                    <li key={many} className="flex items-baseline gap-2">
                      <span aria-hidden className="size-1 shrink-0 translate-y-[-2px] rounded-full bg-ask" />
                      <span>
                        <span className="num">{formatCount(count)}</span> {count === 1 ? one : many}
                      </span>
                    </li>
                  ))}
              </ul>
              <p className="mt-4 text-sm text-ask">This can't be undone.</p>
            </>
          )}
          {error && (
            <p role="alert" className="mt-4 rounded-md border border-ask/40 px-3 py-2 text-sm text-ask">
              {error}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-6 py-4">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={() => dialog.current?.close()}
            className={`h-9 rounded-md border border-line px-4 text-sm font-medium hover:border-muted disabled:opacity-50 ${ring}`}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void reset()}
            className={`h-9 rounded-md bg-ask-fill px-4 text-sm font-semibold text-white disabled:opacity-50 ${ring}`}
          >
            {busy ? "Resetting…" : "Reset account"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
