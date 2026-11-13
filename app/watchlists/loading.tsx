import { Bone, PanelBone } from "@/components/skeleton";

// The list of watchlists beside the open one, for /watchlists and each watchlist under it.
export default function Loading() {
  return (
    <section aria-busy="true" className="grid gap-6 py-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start">
      <span role="status" className="sr-only">
        Loading watchlists
      </span>
      <aside className="rounded-md border border-line bg-paper">
        <h2 className="border-b border-line px-4 py-3 font-semibold">My watchlists</h2>
        <div aria-hidden className="grid gap-3 p-4">
          <Bone className="h-5 w-full" />
          <Bone className="h-5 w-4/5" />
          <Bone className="h-5 w-2/3" />
        </div>
      </aside>
      <div aria-hidden className="min-w-0">
        <Bone className="h-9 w-64 max-w-full" />
        <Bone className="mt-3 h-4 w-72 max-w-full" />
        <Bone className="mt-5 h-10 w-full" />
        <PanelBone rows={4} className="mt-6" />
      </div>
    </section>
  );
}
