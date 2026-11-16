import { Bone, PageSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Price alerts">
      <div aria-hidden>
        <div className="mt-6 rounded-lg border border-line bg-paper p-4 sm:p-5">
          <Bone className="h-5 w-24" />
          <Bone className="mt-3 h-10 w-full" />
        </div>
        <Bone className="mt-8 h-5 w-28" />
        <div className="mt-3 divide-y divide-line rounded-lg border border-line bg-paper px-4">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex items-center gap-3 py-3.5">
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
