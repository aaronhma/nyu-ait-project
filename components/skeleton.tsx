import type { ReactNode } from "react";

// Placeholders shown the instant a link is clicked, while the page's own data
// is on its way. Each route's loading.tsx lays them out like the page they
// stand in for, so the real content lands where its placeholder was.

// A soft block where content will be.
export function Bone({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`block rounded-md bg-line/50 motion-safe:animate-pulse ${className}`} />;
}

// A page's placeholder: its real title straight away, over the bones.
export function PageSkeleton({
  title,
  subtitle = true,
  className = "py-2",
  children,
}: {
  title: string;
  // A bone under the title, for pages with a line of text there.
  subtitle?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-busy="true" className={className}>
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      {subtitle && <Bone className="mt-2.5 h-4 w-72 max-w-full" />}
      <span role="status" className="sr-only">
        Loading {title}
      </span>
      {children}
    </section>
  );
}

// A bordered panel with a heading bar, like the ones on the dashboard, the
// portfolio and the alerts page, holding `rows` lines.
export function PanelBone({ rows = 4, className = "" }: { rows?: number; className?: string }) {
  return (
    <div aria-hidden className={`rounded-md border border-line bg-paper ${className}`}>
      <div className="border-b border-line px-4 py-3.5">
        <Bone className="h-4 w-32" />
      </div>
      <div className="grid gap-4 px-4 py-4">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="flex items-center justify-between gap-6">
            <Bone className="h-4 w-1/2" />
            <Bone className="h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
