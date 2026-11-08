import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ResetPaperAccount } from "@/components/reset-paper-account";
import { getCurrentUser } from "@/lib/auth";
import { formatCount, formatMoney, formatPnl } from "@/lib/markets/format";
import { getOddsFormat } from "@/lib/odds";
import { hasSupabaseSecret } from "@/lib/supabase/env";
import { syncPaper } from "@/lib/trading/paper";
import { loadPaperAccount } from "@/lib/trading/portfolio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Accounts - Polytrading" };

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export default async function AccountsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/accounts");

  // Fill resting orders and pay out settled markets first, so the numbers are current.
  await syncPaper(user.id);
  const account = await loadPaperAccount(await getOddsFormat());

  return (
    <section className="py-2">
      <h1 className="text-3xl font-semibold tracking-tight">Accounts</h1>
      <p className="mt-1 text-sm text-muted">Where your orders go. Every account starts with a $10,000 paper balance.</p>

      {!account ? (
        <p className="mt-8 max-w-md text-muted">
          {hasSupabaseSecret()
            ? "No paper account was found for you."
            : "Paper trading needs SUPABASE_SECRET_KEY in .env.local."}
        </p>
      ) : (
        <div className="mt-8 grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <article aria-labelledby="paper-title" className="rounded-xl border border-line bg-paper p-6 sm:p-8">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h2 id="paper-title" className="text-xl font-semibold">
                  {account.label}
                </h2>
                <span className="rounded border border-line px-1.5 py-px text-[0.6875rem] leading-4 font-medium tracking-wide text-muted uppercase">
                  Simulated
                </span>
              </div>
              <span className="flex items-center gap-1.5 text-sm text-bid">
                <span aria-hidden className="size-1.5 rounded-full bg-bid" />
                Active
              </span>
            </header>

            <div className="mt-8">
              <p className="text-sm text-muted">Account value</p>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="num text-5xl font-medium tracking-tight">{formatMoney(account.equity)}</span>
                <span className={`num text-base ${tone(account.pnl)}`}>
                  {formatPnl(account.pnl)} ({percent(account.pnl / account.startingCash)})
                </span>
                <span className="text-sm text-muted">since the {formatMoney(account.startingCash)} start</span>
              </p>
            </div>

            <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-line pt-6 sm:grid-cols-4">
              <Stat label="Cash" value={formatMoney(account.cash)} />
              <Stat
                label="Available to trade"
                value={formatMoney(account.cash - account.reserved)}
                hint={account.reserved > 0 ? `${formatMoney(account.reserved)} held by resting buys` : undefined}
              />
              <Stat label="In positions" value={formatMoney(account.positionsValue)} hint="At live prices" />
              <Stat label="Starting balance" value={formatMoney(account.startingCash)} />
            </dl>

            <p className="mt-8 text-sm leading-relaxed text-muted">
              Orders fill against the live order books of Kalshi and Polymarket US, and pay the fees each venue would
              charge. Nothing real is at stake.
            </p>
            <Link
              href={`/portfolio?account=${account.id}`}
              className={`group mt-3 inline-flex items-center gap-1 rounded-sm text-sm font-medium text-accent hover:underline ${ring}`}
            >
              View positions and journal
              <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>

            <div className="mt-8 flex flex-wrap items-start justify-between gap-x-8 gap-y-4 border-t border-line pt-6">
              <div className="max-w-md">
                <h3 className="font-medium">Start over</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Reset to $10,000 and delete every order, position, payout and journal note on this account.
                </p>
              </div>
              <ResetPaperAccount accountId={account.id} counts={account.counts} />
            </div>
          </article>

          <aside aria-labelledby="activity-title">
            <h2 id="activity-title" className="text-lg font-semibold">
              Trading Activity
            </h2>
            <dl className="mt-3 divide-y divide-line border-y border-line text-sm">
              <Row label="Open positions" value={account.counts.positions} />
              <Row label="Resting orders" value={account.counts.openOrders} />
              <Row label="Orders placed" value={account.counts.orders} />
              <Row label="Orders filled" value={account.counts.filled} />
              <Row label="Journal notes" value={account.counts.notes} />
              <Row label="Market payouts" value={account.counts.settlements} />
            </dl>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              Your account was created on{" "}
              {new Date(account.openedAt).toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
              .
            </p>
          </aside>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num mt-1 truncate text-lg">{value}</dd>
      {hint && <dd className="mt-0.5 text-xs text-muted">{hint}</dd>}
    </div>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className="num text-ink">{formatCount(value)}</dd>
    </div>
  );
}

function tone(value: number) {
  return value > 0.005 ? "text-bid" : value < -0.005 ? "text-ask" : "text-muted";
}

function percent(ratio: number) {
  const value = Math.round(ratio * 1000) / 10;
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}%`;
}
