"use client";

import { useEffect, useState, type FormEvent } from "react";
import { sendMagicLink } from "@/app/auth/actions";
import {
  PENDING_EMAIL_KEY,
  parsePendingEmail,
  serializePendingEmail,
} from "@/lib/pending-email";

const RESEND_MS = 60_000;

export function AuthForm({
  setupError,
  nextPath,
}: {
  setupError?: string;
  nextPath: string;
}) {
  const [step, setStep] = useState<"email" | "sent">("email");
  const [email, setEmail] = useState("");
  const [sentAt, setSentAt] = useState(0);
  const [error, setError] = useState(setupError ?? null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // The address stays in this tab only. A refresh restores the "check your
    // email" step without putting the address in the URL.
    const saved = parsePendingEmail(readStorage(), Date.now());
    if (saved) {
      const raw = readStorage();
      setEmail(saved);
      setSentAt(raw ? readSentAt(raw) : 0);
      setStep("sent");
    } else {
      clearStorage();
      document.documentElement.classList.remove("auth-sent");
    }
  }, []);

  useEffect(() => {
    if (step !== "sent") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [step]);

  const waitSeconds = Math.max(0, Math.ceil((RESEND_MS - (now - sentAt)) / 1000));

  async function send(address: string) {
    setBusy(true);
    setError(null);
    const result = await sendMagicLink(address, nextPath);
    setBusy(false);
    if ("error" in result) {
      setError(result.error);
      return false;
    }
    const stamped = Date.now();
    const normalized = address.trim().toLowerCase();
    writeStorage(normalized, stamped);
    setEmail(normalized);
    setSentAt(stamped);
    setNow(stamped);
    setStep("sent");
    return true;
  }

  if (step === "email") {
    return (
      <form
        className="auth-email-step mt-8 grid gap-4"
        noValidate
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          void send(email);
        }}
      >
        <label className="grid gap-2 text-sm" htmlFor="email">
          Email
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            autoFocus
            spellCheck={false}
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(null);
            }}
            className="rounded-md border border-line bg-paper px-3 py-2.5 text-base text-ink outline-none focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
        </label>
        {error ? (
          <p role="alert" className="text-sm text-ask">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className="justify-self-start rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
        >
          {busy ? "Sending link" : "Email link"}
        </button>
      </form>
    );
  }

  return (
    <div className="mt-8 grid gap-4">
      <p className="text-sm leading-relaxed text-muted">
        Check <span className="text-ink">{email}</span> for a sign-in link.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-ask">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <button
          type="button"
          disabled={busy || waitSeconds > 0}
          className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
          onClick={() => {
            void send(email);
          }}
        >
          {waitSeconds > 0 ? `Resend link in ${waitSeconds}s` : "Resend link"}
        </button>
        <button
          type="button"
          className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onClick={() => {
            clearStorage();
            document.documentElement.classList.remove("auth-sent");
            setStep("email");
            setError(null);
          }}
        >
          Use a different email
        </button>
      </div>
    </div>
  );
}

function readStorage() {
  try {
    return sessionStorage.getItem(PENDING_EMAIL_KEY);
  } catch {
    return null;
  }
}

function readSentAt(raw: string) {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !("sentAt" in parsed)) return 0;
    return typeof parsed.sentAt === "number" ? parsed.sentAt : 0;
  } catch {
    return 0;
  }
}

function writeStorage(email: string, sentAt: number) {
  try {
    sessionStorage.setItem(PENDING_EMAIL_KEY, serializePendingEmail(email, sentAt));
    document.documentElement.classList.add("auth-sent");
  } catch {
    // Private mode can block storage. The sent step still works until refresh.
  }
}

function clearStorage() {
  try {
    sessionStorage.removeItem(PENDING_EMAIL_KEY);
  } catch {
    // The in-memory step still resets.
  }
}
