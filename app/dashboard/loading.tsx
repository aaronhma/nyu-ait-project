import { Bone, PageSkeleton, PanelBone } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Dashboard">
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((card) => (
          <div key={card} aria-hidden className="grid gap-2.5 rounded-md border border-line bg-paper px-4 py-3.5">
            <Bone className="h-4 w-24" />
            <Bone className="h-4 w-full" />
            <Bone className="h-4 w-full" />
            <Bone className="h-4 w-2/3" />
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <PanelBone rows={5} />
        <PanelBone rows={3} />
        <PanelBone rows={4} />
        <PanelBone rows={3} />
      </div>
    </PageSkeleton>
  );
}
