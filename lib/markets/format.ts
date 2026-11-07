export function formatCents(price: number | null): string {
  if (price == null || !Number.isFinite(price)) return "—";
  const cents = Math.round(price * 1000) / 10;
  return `${Number.isInteger(cents) ? String(cents) : cents.toFixed(1)}¢`;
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

export function formatClose(iso: string | null): string {
  return formatEastern(iso, { month: "short", day: "numeric" });
}

export function formatClock(iso: string): string {
  return formatEastern(iso, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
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
