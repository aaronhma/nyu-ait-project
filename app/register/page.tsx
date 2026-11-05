import Link from "next/link";
import { register } from "@/app/auth/actions";
import { hasSupabaseEnv } from "@/lib/supabase/env";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const configured = hasSupabaseEnv();

  return (
    <section className="mx-auto max-w-sm">
      <h1 className="text-2xl font-bold tracking-tight">Sign up</h1>
      <p className="mt-2 text-sm text-muted">
        Already registered?{" "}
        <Link href="/login" className="text-ink underline">
          Log in
        </Link>
      </p>
      {error ? <p className="mt-4 text-sm text-ask">{error}</p> : null}
      {configured ? (
        <form action={register} className="mt-6 grid gap-4">
          <label className="grid gap-1 text-sm">
            Username
            <input
              name="username"
              autoComplete="username"
              required
              minLength={3}
              maxLength={40}
              pattern="[A-Za-z0-9_]+"
              className="rounded border border-line px-3 py-2"
            />
          </label>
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
              autoComplete="new-password"
              required
              minLength={8}
              className="rounded border border-line px-3 py-2"
            />
          </label>
          <button
            type="submit"
            className="rounded bg-ink px-3 py-2 text-white"
          >
            Create account
          </button>
          <p className="text-sm text-muted">
            A new account starts with a $10,000 paper account.
          </p>
        </form>
      ) : (
        <p className="mt-6 text-sm text-muted">
          Copy <code className="num">.env.example</code> to{" "}
          <code className="num">.env.local</code> and set{" "}
          <code className="num">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="num">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>.
          Then run the SQL migration in{" "}
          <code className="num">supabase/migrations</code>.
        </p>
      )}
    </section>
  );
}
