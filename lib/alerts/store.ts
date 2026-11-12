import "server-only";

import { formatAgo, formatOdds, limitUnit, type OddsFormat } from "@/lib/markets/format";
import { loadEvent } from "@/lib/markets/load";
import { marketPath } from "@/lib/markets/query";
import type { Contract, ListedEvent } from "@/lib/markets/types";
import { hasSupabaseSecret } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { liveContracts, PLATFORM_OF, saveMarket, type MarketRef } from "@/lib/trading/paper";
import { UUID } from "@/lib/watchlists/store";
import {
  alertPrice,
  crossed,
  judge,
  MAX_ACTIVE_ALERTS,
  parseAlertRequest,
  sortAlerts,
  type AlertBook,
  type AlertCondition,
  type AlertRow,
  type AlertStatus,
} from "./model";

// Everything here reads and writes with the signed-in user's session, so row
// level security keeps each user to their own alerts. The one exception is the
// shared markets table, which saveMarket writes with the secret key.
//
// No job watches prices in the background. Alerts are checked whenever they
// are loaded, which a signed-in browser does every few seconds on every page
// (see components/alerts-provider.tsx).

type StoredAlert = {
  id: string;
  condition: AlertCondition;
  price: number;
  status: AlertStatus;
  note: string | null;
  triggered_at: string | null;
  triggered_price: number | null;
  created_at: string;
  market: MarketRef & { title: string; outcome: string | null; status: string };
};
const FIELDS = `id, condition, price, status, note, triggered_at, triggered_price, created_at,
  market:markets(id, venue, ticker, event_ticker, title, outcome, status)`;

// Waiting alerts sort first, so these are all of them and the latest of the rest.
const LISTED = 100;

type Result<T> = T | { error: string };

// The user's alerts, checked against live prices on the way out: one whose
// level was reached is marked triggered, and one whose market resolved without
// reaching it expires. A market the exchange did not answer for is left as it was.
export async function loadAlerts(): Promise<AlertBook> {
  // Stamped before the read, so a change saved after it always counts as newer.
  const fetchedAt = new Date().toISOString();
  const supabase = await createClient();
  const { data } = await supabase
    .from("alerts")
    .select(FIELDS)
    .order("status")
    .order("created_at", { ascending: false })
    .limit(LISTED)
    .overrideTypes<StoredAlert[], { merge: false }>();
  const stored = data ?? [];
  const live = await liveContracts(stored.map((alert) => alert.market));

  const now = Date.now();
  const fired: string[] = [];
  const rows: AlertRow[] = [];
  for (const alert of stored) {
    const contract = live.get(alert.market.id)?.contract ?? null;
    const verdict = alert.status === "active" && contract ? judge(alert.condition, alert.price, contract) : "hold";
    if (verdict === "hold" || !contract) {
      rows.push(toRow(alert, contract, now));
      continue;
    }
    const change =
      verdict === "trigger"
        ? { status: "triggered" as const, triggered_at: new Date(now).toISOString(), triggered_price: alertPrice(contract) }
        : { status: "canceled" as const };
    // Only while it is still waiting, so two tabs checking at once trigger it once.
    const { data: changed } = await supabase
      .from("alerts")
      .update(change)
      .eq("id", alert.id)
      .eq("status", "active")
      .select("id");
    if (changed?.length) {
      if (verdict === "trigger") fired.push(alert.id);
      rows.push(toRow({ ...alert, ...change }, contract, now));
      continue;
    }
    // Another request got there first, or the alert was deleted meanwhile.
    const { data: current } = await supabase.from("alerts").select(FIELDS).eq("id", alert.id).maybeSingle<StoredAlert>();
    if (current) rows.push(toRow(current, contract, now));
  }
  return { rows: sortAlerts(rows), fired, fetchedAt };
}

// Sets an alert on one contract of an event, checked against the exchange first.
export async function createAlert(
  userId: string,
  input: unknown,
  odds: OddsFormat,
): Promise<Result<{ alert: AlertRow; at: string }>> {
  if (!hasSupabaseSecret()) return { error: "Setting alerts needs SUPABASE_SECRET_KEY in .env.local." };
  const request = parseAlertRequest(input);
  if (typeof request === "string") return { error: request };

  let event: ListedEvent | null;
  try {
    event = await loadEvent(request.platform, request.eventId);
  } catch {
    return { error: "The exchange did not answer. Try again in a moment." };
  }
  const contract = event?.contracts.find((item) => item.id === request.contractId);
  if (!event || !contract) return { error: "This market is no longer listed." };
  if (!contract.open) return { error: "This market is closed, so its price won't move." };

  // An alert the price has already passed would go off the moment it is set.
  const price = alertPrice(contract);
  if (crossed(request.condition, price, request.price)) {
    const now = formatOdds(price, limitUnit(odds));
    return { error: `YES is already at ${now}. Set a level ${request.condition === "above" ? "above" : "below"} that.` };
  }

  const supabase = await createClient();
  const { data: waiting } = await supabase
    .from("alerts")
    .select("market_id, condition, price")
    .eq("status", "active")
    .overrideTypes<{ market_id: string; condition: AlertCondition; price: number }[], { merge: false }>();
  if ((waiting ?? []).length >= MAX_ACTIVE_ALERTS) {
    return { error: `You can have ${MAX_ACTIVE_ALERTS} alerts waiting at once. Cancel one first.` };
  }

  const marketId = await saveMarket(event, contract);
  if (!marketId) return { error: "Could not set the alert. Try again." };
  const same = (alert: { market_id: string; condition: AlertCondition; price: number }) =>
    alert.market_id === marketId && alert.condition === request.condition && Math.abs(alert.price - request.price) < 1e-6;
  if ((waiting ?? []).some(same)) return { error: "You already have this alert." };

  const { data: created } = await supabase
    .from("alerts")
    .insert({
      user_id: userId,
      market_id: marketId,
      condition: request.condition,
      price: request.price,
      note: request.note,
    })
    .select(FIELDS)
    .maybeSingle<StoredAlert>();
  if (!created) return { error: "Could not set the alert. Try again." };
  return { alert: toRow(created, contract, Date.now()), at: new Date().toISOString() };
}

// Cancels a waiting alert, or clears a finished one off the list.
export async function removeAlert(id: string): Promise<Result<{ at: string }>> {
  const gone = { error: "This alert no longer exists." };
  if (!UUID.test(id)) return gone;
  const supabase = await createClient();
  const { data } = await supabase.from("alerts").delete().eq("id", id).select("id");
  return data?.length ? { at: new Date().toISOString() } : gone;
}

function toRow(alert: StoredAlert, contract: Contract | null, now: number): AlertRow {
  const { market } = alert;
  const platform = PLATFORM_OF[market.venue];
  return {
    id: alert.id,
    platform,
    title: market.title,
    outcome: market.outcome && market.outcome.toLowerCase() !== market.title.toLowerCase() ? market.outcome : null,
    href: `${marketPath(platform, market.event_ticker)}?${new URLSearchParams({ outcome: market.ticker })}`,
    condition: alert.condition,
    price: alert.price,
    now: contract ? alertPrice(contract) : null,
    open: contract ? contract.open : market.status === "open",
    status: alert.status,
    note: alert.note,
    createdAt: alert.created_at,
    triggeredAt: alert.triggered_at,
    triggeredPrice: alert.triggered_price,
    ago: alert.triggered_at ? formatAgo(alert.triggered_at, now) : null,
  };
}
