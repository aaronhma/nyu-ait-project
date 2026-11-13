import { Bone } from "@/components/skeleton";

// The event page's shape: its header, price and chart on the left, the order
// ticket in its rail on the right.
export default function Loading() {
  return (
    <article aria-busy="true" className="relative py-6">
      <span role="status" className="sr-only">
        Loading market
      </span>
      <div aria-hidden className="min-w-0 lg:mr-[calc(22rem+2.5rem)] xl:mr-[calc(22rem+4rem)]">
        <div className="flex items-center gap-4">
          <Bone className="size-16 shrink-0 rounded-2xl" />
          <div className="grid flex-1 gap-2.5">
            <Bone className="h-7 w-3/4" />
            <Bone className="h-4 w-56 max-w-full" />
          </div>
        </div>
        <Bone className="mt-10 h-12 w-40" />
        <Bone className="mt-8 h-72 w-full sm:h-96" />
        <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid-cols-5">
          {[0, 1, 2, 3, 4].map((stat) => (
            <div key={stat} className="grid gap-2">
              <Bone className="h-3 w-16" />
              <Bone className="h-5 w-20" />
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden className="mt-12 lg:absolute lg:top-6 lg:right-0 lg:mt-0 lg:w-[22rem]">
        <div className="grid gap-4 rounded-xl border border-line bg-paper p-5">
          <Bone className="h-6 w-2/3" />
          <Bone className="h-8 w-full" />
          <div className="grid grid-cols-2 gap-2">
            <Bone className="h-11" />
            <Bone className="h-11" />
          </div>
          <Bone className="h-11 w-full" />
          <Bone className="h-24 w-full" />
          <Bone className="h-11 w-full" />
        </div>
      </div>
    </article>
  );
}
