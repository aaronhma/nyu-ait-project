"use client";

import { useEffect, useState } from "react";
import { sendMagicLink } from "@/app/auth/actions";
import { forgetPendingEmail, loadPendingEmail, savePendingEmail } from "@/lib/pending-email";

const RESEND_MS = 60_000;

const textButton =
  "text-sm text-muted underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

// While a link is pending, `auth-sent` on <html> hides the email step. The boot
// script sets it before paint, so a refresh does not flash the email form.
function startOver() {
  forgetPendingEmail();
  document.documentElement.classList.remove("auth-sent");
}

export function AuthForm({ setupError, nextPath }: { setupError?: string; nextPath: string }) {
  const [step, setStep] = useState<"email" | "sent">("email");
  const [email, setEmail] = useState("");
  const [sentAt, setSentAt] = useState(0);
  const [error, setError] = useState(setupError ?? null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // A refresh restores the "check your email" step without putting the address in the URL.
    const saved = loadPendingEmail(Date.now());
    if (saved) {
      setEmail(saved.email);
      setSentAt(saved.sentAt);
      setStep("sent");
    } else {
      startOver();
    }
  }, []);

  useEffect(() => {
    if (step !== "sent") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [step]);

  const waitSeconds = Math.max(0, Math.ceil((RESEND_MS - (now - sentAt)) / 1000));
  const errorMessage = error && (
    <p role="alert" className="text-sm text-ask">
      {error}
    </p>
  );

  async function send(address: string) {
    setBusy(true);
    setError(null);
    const result = await sendMagicLink(address, nextPath);
    setBusy(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    const stamped = Date.now();
    const normalized = address.trim().toLowerCase();
    if (savePendingEmail(normalized, stamped)) document.documentElement.classList.add("auth-sent");
    setEmail(normalized);
    setSentAt(stamped);
    setNow(stamped);
    setStep("sent");
  }

  if (step === "email") {
    return (
      <form
        className="auth-email-step mt-8 grid gap-4"
        noValidate
        onSubmit={(event) => {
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
        {errorMessage}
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
      {errorMessage}
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <button
          type="button"
          disabled={busy || waitSeconds > 0}
          className={`${textButton} disabled:opacity-50`}
          onClick={() => void send(email)}
        >
          {waitSeconds > 0 ? `Resend link in ${waitSeconds}s` : "Resend link"}
        </button>
        <button
          type="button"
          className={textButton}
          onClick={() => {
            startOver();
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
