import { AuthForm } from "@/components/auth-form";
import { safeNext } from "@/lib/auth-redirect";
import { hasSupabaseEnv } from "@/lib/supabase/env";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const configured = hasSupabaseEnv();

  return (
    <section className="max-w-md py-8 sm:py-14">
      <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-3 leading-relaxed text-muted">
        Enter your email. We&apos;ll send a sign-in link. A new address gets an
        account and a $10,000 paper balance.
      </p>
      {configured ? (
        <AuthForm setupError={error} nextPath={safeNext(next)} />
      ) : (
        <p className="mt-6 text-sm leading-relaxed text-muted">
          Copy <code className="num">.env.example</code> to{" "}
          <code className="num">.env.local</code> and set{" "}
          <code className="num">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="num">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>.
          Allow <code className="num">http://localhost:3000/auth/callback</code> as
          a redirect URL, and keep{" "}
          <code className="num">{"{{ .ConfirmationURL }}"}</code> in the Magic
          Link email template.
        </p>
      )}
    </section>
  );
}
