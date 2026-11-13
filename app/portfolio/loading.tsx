import { Bone, PageSkeleton, PanelBone } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Portfolio" subtitle={false} className="py-6">
      {[0, 1].map((row) => (
        <div key={row} aria-hidden className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-4 ${row === 0 ? "mt-6" : "mt-3"}`}>
          {[0, 1, 2, 3].map((stat) => (
            <div key={stat} className="grid gap-2.5 rounded-md border border-line bg-paper px-4 py-3.5">
              <Bone className="h-3 w-24" />
              <Bone className="h-7 w-28" />
            </div>
          ))}
        </div>
      ))}
      <PanelBone rows={3} className="mt-6" />
      <PanelBone rows={2} className="mt-6" />
      <PanelBone rows={5} className="mt-6" />
    </PageSkeleton>
  );
}
