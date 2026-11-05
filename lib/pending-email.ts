export const PENDING_EMAIL_KEY = "polytrading.pending-email";

// Matches the default Supabase magic-link lifetime.
export const PENDING_EMAIL_TTL_MS = 60 * 60 * 1000;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmail(value: string) {
  return EMAIL.test(value);
}

export function serializePendingEmail(email: string, sentAt: number) {
  return JSON.stringify({ email, sentAt });
}

// Reads the address saved after a link is sent. Returns null when the value
// is missing, malformed, or older than the link lifetime.
export function parsePendingEmail(raw: string | null, now: number) {
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;

    const email = "email" in parsed ? parsed.email : undefined;
    const sentAt = "sentAt" in parsed ? parsed.sentAt : undefined;
    if (typeof email !== "string" || typeof sentAt !== "number") return null;
    if (!Number.isFinite(sentAt)) return null;
    if (sentAt > now + 60_000) return null;
    if (now - sentAt > PENDING_EMAIL_TTL_MS) return null;

    const normalized = email.trim().toLowerCase();
    if (!isEmail(normalized)) return null;
    return normalized;
  } catch {
    return null;
  }
}
