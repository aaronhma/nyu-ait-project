import { Bone, PageSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Accounts">
      <div aria-hidden className="mt-8 grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid gap-8 rounded-xl border border-line bg-paper p-6 sm:p-8">
          <Bone className="h-6 w-32" />
          <Bone className="h-12 w-64 max-w-full" />
          <div className="grid grid-cols-2 gap-6 border-t border-line pt-6 sm:grid-cols-4">
            {[0, 1, 2, 3].map((stat) => (
              <div key={stat} className="grid gap-2">
                <Bone className="h-3 w-20" />
                <Bone className="h-5 w-24" />
              </div>
            ))}
          </div>
          <Bone className="h-4 w-full" />
        </div>
        <div className="grid content-start gap-4">
          <Bone className="h-5 w-36" />
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <Bone key={row} className="h-4 w-full" />
          ))}
        </div>
      </div>
    </PageSkeleton>
  );
}
