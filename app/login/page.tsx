import Link from "next/link";
import { login } from "@/app/auth/actions";
import { hasSupabaseEnv } from "@/lib/supabase/env";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { error, message } = await searchParams;
  const configured = hasSupabaseEnv();

  return (
    <section className="mx-auto max-w-sm">
      <h1 className="text-2xl font-bold tracking-tight">Log in</h1>
      <p className="mt-2 text-sm text-muted">
        No account yet?{" "}
        <Link href="/register" className="text-ink underline">
          Sign up
        </Link>
      </p>
      {message ? <p className="mt-4 text-sm text-bid">{message}</p> : null}
      {error ? <p className="mt-4 text-sm text-ask">{error}</p> : null}
      {configured ? (
        <form action={login} className="mt-6 grid gap-4">
          <label className="grid gap-1 text-sm">
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              className="rounded border border-line px-3 py-2"
            />
          </label>
          <label className="grid gap-1 text-sm">
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className="rounded border border-line px-3 py-2"
            />
          </label>
          <button
            type="submit"
            className="rounded bg-ink px-3 py-2 text-white"
          >
            Log in
          </button>
        </form>
      ) : (
        <p className="mt-6 text-sm text-muted">
          Copy <code className="num">.env.example</code> to{" "}
          <code className="num">.env.local</code> and set{" "}
          <code className="num">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="num">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>.
        </p>
      )}
    </section>
  );
}
