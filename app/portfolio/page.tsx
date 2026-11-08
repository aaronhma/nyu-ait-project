import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Chip } from "@/components/chip";
import { Activity, AutoRefresh, OpenOrders, Positions } from "@/components/portfolio";
import { getCurrentUser } from "@/lib/auth";
import { formatCount, formatMoney, formatPnl } from "@/lib/markets/format";
import { getOddsFormat } from "@/lib/odds";
import { hasSupabaseSecret } from "@/lib/supabase/env";
import { syncPaper } from "@/lib/trading/paper";
import { loadPortfolio, type TrackRecord } from "@/lib/trading/portfolio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Portfolio - Polytrading" };

export default async function PortfolioPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/portfolio");

  // Fill resting orders and pay out settled markets before showing the book.
  await syncPaper(user.id);
  const { account } = await searchParams;
  const odds = await getOddsFormat();
  const portfolio = await loadPortfolio(typeof account === "string" ? account : undefined, odds);
  const { summary, record, positions, openOrders } = portfolio;
  const tabs = [{ id: null, label: "All accounts" }, ...portfolio.accounts];
  // Which account a row belongs to only matters when several are shown together.
  const showAccount = portfolio.accountId == null && portfolio.accounts.length > 1;

  return (
    <section className="py-6">
      <AutoRefresh every={15_000} />
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <h1 className="text-3xl font-semibold tracking-tight">Portfolio</h1>
        <nav aria-label="Accounts" className="flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <Chip
              key={tab.id ?? "all"}
              href={tab.id ? `/portfolio?account=${tab.id}` : "/portfolio"}
              active={portfolio.accountId === tab.id}
            >
              {tab.label}
            </Chip>
          ))}
        </nav>
      </div>

      {!hasSupabaseSecret() && (
        <p role="alert" className="mt-4 max-w-2xl text-sm text-ask">
          Paper trading needs <code className="num">SUPABASE_SECRET_KEY</code> in{" "}
          <code className="num">.env.local</code> and the paper trading migration run in Supabase.
        </p>
      )}

      <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Cash" value={formatMoney(summary.cash)} />
        <Stat label="Positions value" value={formatMoney(summary.positionsValue)} />
        <Stat label="Unrealized P&L" value={formatPnl(summary.unrealized)} tone={tone(summary.unrealized)} />
        <Stat
          label="Realized P&L"
          value={formatPnl(summary.realized)}
          tone={tone(summary.realized)}
          hint="After fees"
        />
      </dl>

      <Record record={record} />

      <Positions rows={positions} showAccount={showAccount} />
      <OpenOrders rows={openOrders} showAccount={showAccount} />
      <Activity rows={portfolio.activity} showAccount={showAccount} />
    </section>
  );
}

// Wins and losses from closing trades: sales, and markets that paid out.
function Record({ record }: { record: TrackRecord }) {
  const closed = record.wins + record.losses;
  return (
    <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Stat
        label="Win rate"
        hint="Sales and payouts"
        value={closed > 0 ? `${Math.round((record.wins / closed) * 100)}%` : "—"}
        sub={
          closed > 0 ? (
            <>
              <span className="text-bid">{record.wins} won</span> · <span className="text-ask">{record.losses} lost</span>
              <span aria-hidden className="mt-2 flex h-1 overflow-hidden rounded-full bg-ask/70">
                <span className="bg-bid" style={{ width: `${(record.wins / closed) * 100}%` }} />
              </span>
            </>
          ) : (
            "No closed trades yet"
          )
        }
      />
      <Stat
        label="Biggest win"
        value={record.best ? formatPnl(record.best.profit) : "—"}
        tone={record.best ? "text-bid" : ""}
        sub={record.best?.market ?? "No winning trades yet"}
      />
      <Stat
        label="Biggest loss"
        value={record.worst ? formatPnl(record.worst.profit) : "—"}
        tone={record.worst ? "text-ask" : ""}
        sub={record.worst?.market ?? "No losing trades yet"}
      />
      <Stat
        label="Trades"
        value={formatCount(record.trades)}
        sub={`${formatMoney(record.volume)} traded · ${formatMoney(record.fees)} fees`}
      />
    </dl>
  );
}

// Green for gains, red for losses, plain for anything that rounds to $0.00.
function tone(value: number | null) {
  if (value == null || Math.abs(value) < 0.005) return "";
  return value > 0 ? "text-bid" : "text-ask";
}

function Stat({
  label,
  value,
  tone = "",
  hint,
  sub,
}: {
  label: string;
  value: string;
  tone?: string;
  hint?: string;
  sub?: ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-md border border-line bg-paper px-4 py-3">
      <dt className="text-xs font-medium tracking-wide text-muted uppercase">
        {label}
        {hint && <span className="ml-2 font-normal tracking-normal normal-case">{hint}</span>}
      </dt>
      <dd className={`num mt-1 text-2xl font-semibold ${tone}`}>{value}</dd>
      {sub && (
        <dd className="mt-1 truncate text-xs text-muted" title={typeof sub === "string" ? sub : undefined}>
          {sub}
        </dd>
      )}
    </div>
  );
}
