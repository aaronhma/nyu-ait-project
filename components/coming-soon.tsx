// A page that is planned but not built yet.
export function ComingSoon({ title }: { title: string }) {
  return (
    <section className="py-2">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted">Coming soon.</p>
    </section>
  );
}
