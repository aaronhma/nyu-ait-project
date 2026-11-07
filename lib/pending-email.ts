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
    if (!Number.isFinite(sentAt) || sentAt > now + 60_000 || now - sentAt > PENDING_EMAIL_TTL_MS) {
      return null;
    }

    const normalized = email.trim().toLowerCase();
    return isEmail(normalized) ? { email: normalized, sentAt } : null;
  } catch {
    return null;
  }
}

// The address lives in sessionStorage, so it stays in this tab. Storage can be
// blocked (private mode); the sign-in steps then work until a refresh.
export function loadPendingEmail(now: number) {
  try {
    return parsePendingEmail(sessionStorage.getItem(PENDING_EMAIL_KEY), now);
  } catch {
    return null;
  }
}

export function savePendingEmail(email: string, sentAt: number) {
  try {
    sessionStorage.setItem(PENDING_EMAIL_KEY, serializePendingEmail(email, sentAt));
    return true;
  } catch {
    return false;
  }
}

export function forgetPendingEmail() {
  try {
    sessionStorage.removeItem(PENDING_EMAIL_KEY);
  } catch {
    // Blocked storage holds nothing to clear.
  }
}
