// How a reader sees prices. 0.635 shows as "63.5%" in percent, "63.5¢" as a
// price, and "1.57" in decimal odds: the payout for each $1 staked.
export const ODDS_FORMATS = ["percent", "price", "decimal"] as const;
export type OddsFormat = (typeof ODDS_FORMATS)[number];

const DECIMAL_ODDS = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatOdds(price: number | null, format: OddsFormat): string {
  if (price == null || !Number.isFinite(price)) return "—";
  if (format === "decimal") return price > 0 ? DECIMAL_ODDS.format(1 / price) : "—";
  const cents = Math.round(price * 1000) / 10;
  return `${Number.isInteger(cents) ? String(cents) : cents.toFixed(1)}${format === "percent" ? "%" : "¢"}`;
}

// Limit prices are typed in cents, or in percent when odds show as a percent.
// The number is the same either way.
export function limitUnit(format: OddsFormat): OddsFormat {
  return format === "percent" ? "percent" : "price";
}

export function formatCents(price: number | null): string {
  return formatOdds(price, "price");
}

// How far a price moved: "+6¢", "−3¢", "0¢", or in points when odds show as a
// percent. Decimal odds have no sensible difference, so they get cents too.
export function formatMove(change: number | null, format: OddsFormat): string {
  if (change == null || !Number.isFinite(change)) return "—";
  const cents = Math.round(change * 1000) / 10;
  const size = Math.abs(cents);
  const sign = cents > 0 ? "+" : cents < 0 ? "−" : "";
  return `${sign}${Number.isInteger(size) ? String(size) : size.toFixed(1)}${format === "percent" ? "%" : "¢"}`;
}

export function formatChance(price: number | null): string {
  if (price == null || !Number.isFinite(price)) return "—";
  return `${Math.round(price * 100)}%`;
}

export function formatVolume(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const absolute = Math.abs(value);
  if (absolute >= 1_000_000_000) return `${trim(value / 1_000_000_000)}B`;
  if (absolute >= 1_000_000) return `${trim(value / 1_000_000)}M`;
  if (absolute >= 1_000) return `${trim(value / 1_000)}K`;
  return Math.round(value).toLocaleString("en-US");
}

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const SIGNED_USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  signDisplay: "exceptZero",
});
const COMPACT_USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const COUNT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

// "$10,694.90", "−$3.00"
export function formatMoney(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return USD.format(value).replace("-", "−");
}

// Money for a tight spot, like the nav bar: to the cent below $100,000, then
// "$125.3K" and "$1.2M", so it never runs longer than "$99,999.99".
export function formatBalance(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return Math.abs(value) < 99_999.995 ? formatMoney(value) : COMPACT_USD.format(value).replace("-", "−");
}

// Gains and losses: "+$17.00", "−$4.10", and "$0.00" for anything under half a cent.
export function formatPnl(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return SIGNED_USD.format(value).replace("-", "−");
}

// A return on cost: "+12.5%", "−3%", "0%".
export function formatReturn(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const percent = Math.round(value * 1000) / 10;
  if (percent === 0) return "0%";
  return `${percent > 0 ? "+" : "−"}${Math.abs(percent)}%`;
}

export function formatCount(value: number): string {
  return COUNT.format(value);
}

export function formatClose(iso: string | null): string {
  return formatEastern(iso, { month: "short", day: "numeric" });
}

// "Tuesday, Oct 27", Eastern time
export function formatDay(iso: string): string {
  return formatEastern(iso, { weekday: "long", month: "short", day: "numeric" });
}

export function formatClock(iso: string): string {
  return formatEastern(iso, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
}

// "Nov 7, 3:02 PM", Eastern time
export function formatStamp(iso: string): string {
  return formatEastern(iso, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// "just now", "5m ago", "3h ago", "21d ago"; past a month, the date.
export function formatAgo(iso: string, now: number): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "—";
  const seconds = Math.max(0, (now - then) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3_600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)}h ago`;
  if (seconds < 30 * 86_400) return `${Math.floor(seconds / 86_400)}d ago`;
  const year = (time: number) => new Date(time).getUTCFullYear();
  return formatEastern(iso, { month: "short", day: "numeric", ...(year(then) === year(now) ? {} : { year: "numeric" }) });
}

// "Nov 8, 2026, 1:07 PM", always with the year. Eastern time.
export function formatFullDate(iso: string): string {
  return formatEastern(iso, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

// "Nov 7, 7:30 PM", with the year when it is not this one. Eastern time.
export function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const year = (value: Date) =>
    new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: "America/New_York" }).format(value);
  return formatEastern(iso, {
    month: "short",
    day: "numeric",
    ...(year(date) === year(new Date()) ? {} : { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatEastern(iso: string | null, options: Intl.DateTimeFormatOptions) {
  const date = new Date(iso ?? "");
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "America/New_York" }).format(date);
}

function trim(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}
