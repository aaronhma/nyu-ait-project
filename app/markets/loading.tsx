import { Bone } from "@/components/skeleton";

// The board's own heading stays put. Only the cards are placeholders.
export default function Loading() {
  return (
    <section aria-busy="true" className="py-2">
      <h1 className="text-3xl font-semibold tracking-tight">Markets</h1>
      <p className="mt-1 text-sm text-muted">Kalshi and Polymarket US, side by side.</p>
      <span role="status" className="sr-only">
        Loading markets
      </span>
      <div aria-hidden className="mt-6 flex flex-wrap gap-2">
        <Bone className="h-9 grow basis-full sm:basis-72" />
        <Bone className="h-9 w-28" />
        <Bone className="h-9 w-32" />
        <Bone className="h-9 w-20" />
      </div>
      <Bone className="mt-5 h-8 w-full" />
      <ul aria-hidden className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 9 }, (_, card) => (
          <li key={card} className="grid gap-4 rounded-lg border border-line bg-paper p-4">
            <Bone className="h-3 w-24" />
            <div className="flex items-start gap-3">
              <Bone className="size-10 shrink-0 rounded-lg" />
              <Bone className="h-10 flex-1" />
            </div>
            <Bone className="h-7 w-16" />
            <div className="grid grid-cols-2 gap-2">
              <Bone className="h-9" />
              <Bone className="h-9" />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
