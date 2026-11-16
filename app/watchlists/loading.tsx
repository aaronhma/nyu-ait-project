import { Bone, PageSkeleton } from "@/components/skeleton";

// The tabs over the open watchlist, for /watchlists and each watchlist under it.
export default function Loading() {
  return (
    <PageSkeleton title="Watchlists">
      <div aria-hidden>
        <div className="mt-5 flex gap-6 border-b border-line pb-3">
          <Bone className="h-4 w-28" />
          <Bone className="h-4 w-24" />
          <Bone className="h-4 w-20" />
        </div>
        <Bone className="mt-5 h-10 w-full" />
        <Bone className="mt-4 h-4 w-24" />
        <div className="mt-3 divide-y divide-line rounded-lg border border-line bg-paper">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex items-center gap-3 px-4 py-3">
              <Bone className="size-10 shrink-0 rounded-lg" />
              <div className="grid min-w-0 flex-1 gap-2">
                <Bone className="h-4 w-1/2" />
                <Bone className="h-3 w-1/3" />
              </div>
              <Bone className="h-4 w-12" />
            </div>
          ))}
        </div>
      </div>
    </PageSkeleton>
  );
}
