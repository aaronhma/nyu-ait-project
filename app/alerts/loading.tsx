import { PageSkeleton, PanelBone } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Price alerts">
      <PanelBone rows={1} className="mt-6" />
      <PanelBone rows={4} className="mt-6" />
    </PageSkeleton>
  );
}
