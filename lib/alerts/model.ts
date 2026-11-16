import { markOf } from "../markets/model";
import type { Contract, ListedEvent, Picture, Platform } from "../markets/types";

// Price alerts: the rules for when one goes off, shared by the server, which
// checks them, and the pages, which show them.

export type AlertCondition = "above" | "below";
// "canceled" is an alert whose market resolved before the price got there.
// Canceling one yourself deletes it.
export type AlertStatus = "active" | "triggered" | "canceled";

export const MAX_ALERT_NOTE = 280;
export const MAX_ACTIVE_ALERTS = 25;

export const CONDITION_TEXT: Record<AlertCondition, { will: string; did: string }> = {
  above: { will: "rises above", did: "rose above" },
  below: { will: "falls below", did: "fell below" },
};

// One alert as the pages show it, with its market's price when it was loaded.
export type AlertRow = {
  id: string;
  platform: Platform;
  title: string;
  // Null where it would only repeat the title.
  outcome: string | null;
  // The event page, with this outcome selected.
  href: string;
  // The outcome's picture, else the event's artwork. Empty shows the category's icon.
  images: Picture[];
  categoryKey: ListedEvent["categoryKey"];
  condition: AlertCondition;
  // The level, in dollars: 0.65 is 65¢.
  price: number;
  // The YES price now. Null when the exchange did not answer.
  now: number | null;
  // Whether the market still trades.
  open: boolean;
  status: AlertStatus;
  note: string | null;
  createdAt: string;
  triggeredAt: string | null;
  triggeredPrice: number | null;
  // "2h ago", since it triggered.
  ago: string | null;
};

// What every load of a user's alerts returns. Loading checks them, so `fired`
// names the ones this load triggered, for the toast.
export type AlertBook = { rows: AlertRow[]; fired: string[]; fetchedAt: string };

export type AlertRequest = {
  platform: string;
  eventId: string;
  contractId: string;
  condition: AlertCondition;
  price: number;
  note: string | null;
};

// The YES price alerts watch, which is the one the charts draw: halfway
// between the best bid and ask. With a side of the book empty it is the
// market's last price, and once the market resolves it is what YES paid.
export function alertPrice(contract: Pick<Contract, "yesBid" | "yesAsk" | "last" | "settlement">) {
  return markOf(contract);
}

// Has the price reached the level? Touching it counts.
export function crossed(condition: AlertCondition, price: number | null, level: number) {
  return price != null && (condition === "above" ? price >= level : price <= level);
}

// What a fresh quote means for an alert still waiting. It triggers at its
// level, and at the payout too: YES resolving at $1 is above every level. A
// market that resolves the other way can never get there, so its alerts expire.
export function judge(
  condition: AlertCondition,
  level: number,
  contract: Pick<Contract, "yesBid" | "yesAsk" | "last" | "settlement">,
): "trigger" | "expire" | "hold" {
  if (crossed(condition, alertPrice(contract), level)) return "trigger";
  return contract.settlement != null ? "expire" : "hold";
}

// What can change on an alert that is still waiting: its level, which way the
// price has to cross it, and its note. Its market stays.
export type AlertEdit = Pick<AlertRequest, "condition" | "price" | "note">;

// What the form sends, checked: the request, or what is wrong with it. The
// level arrives in dollars and is kept to a tenth of a cent, the finest step
// prices are shown in.
export function parseAlertRequest(input: unknown): AlertRequest | string {
  const r = (input ?? {}) as Partial<Record<keyof AlertRequest, unknown>>;
  if (typeof r.platform !== "string" || typeof r.eventId !== "string" || typeof r.contractId !== "string") {
    return "Choose a market first.";
  }
  const edit = parseAlertEdit(input);
  if (typeof edit === "string") return edit;
  return { platform: r.platform, eventId: r.eventId, contractId: r.contractId, ...edit };
}

// The same check for a change to an alert already set.
export function parseAlertEdit(input: unknown): AlertEdit | string {
  const r = (input ?? {}) as Partial<Record<keyof AlertEdit, unknown>>;
  if (r.condition !== "above" && r.condition !== "below") return "Choose rises above or falls below.";
  const price = typeof r.price === "number" && Number.isFinite(r.price) ? Math.round(r.price * 1000) / 1000 : 0;
  if (price <= 0 || price >= 1) return "Enter a price between 0¢ and 100¢.";
  const note = r.note ?? "";
  if (typeof note !== "string" || note.length > MAX_ALERT_NOTE) {
    return `Keep the note under ${MAX_ALERT_NOTE} characters.`;
  }
  return { condition: r.condition, price, note: note.trim() || null };
}

const RANK: Record<AlertStatus, number> = { active: 0, triggered: 1, canceled: 2 };

// Alerts still waiting, newest first; then triggered ones, latest first; then
// expired ones.
export function sortAlerts(rows: AlertRow[]) {
  const when = (row: AlertRow) =>
    Date.parse(row.status === "triggered" ? (row.triggeredAt ?? row.createdAt) : row.createdAt);
  return [...rows].sort((left, right) => RANK[left.status] - RANK[right.status] || when(right) - when(left));
}

// A short list's alerts, on the dashboard and under the nav bar's bell: the
// ones that went off, then the ones still waiting. Expired ones are left to
// the alerts page.
export function headlineAlerts(rows: AlertRow[]) {
  return [...rows.filter((row) => row.status === "triggered"), ...rows.filter((row) => row.status === "active")];
}

// When the latest alert went off, in milliseconds, or 0 when none has. The
// bell keeps this as how far the reader has seen. It is the server's clock on
// both sides of the comparison, so a browser's wrong clock can't hide an alert.
export function lastTriggered(rows: AlertRow[]) {
  return Math.max(0, ...rows.map(triggeredTime));
}

// How many alerts went off after `seen`: the number on the bell.
export function countUnseen(rows: AlertRow[], seen: number) {
  return rows.filter((row) => triggeredTime(row) > seen).length;
}

function triggeredTime(row: AlertRow) {
  return row.status === "triggered" ? Date.parse(row.triggeredAt ?? "") || 0 : 0;
}

// "Fed decision in December · Hold rates"
export function alertName(row: Pick<AlertRow, "title" | "outcome">) {
  return row.outcome ? `${row.title} · ${row.outcome}` : row.title;
}
