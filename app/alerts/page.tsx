import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AlertsBoard } from "@/components/alerts-board";
import { loadAlerts } from "@/lib/alerts/store";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Alerts - Polytrading" };

export default async function AlertsPage() {
  if (!(await getCurrentUser())) redirect("/login?next=/alerts");
  const alerts = await loadAlerts();

  return (
    <section className="py-2">
      <h1 className="text-3xl font-semibold tracking-tight">Price alerts</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Get a notification on any page when a market&apos;s YES price, the middle of its best bid and ask, crosses
        your level. Alerts are checked while Polytrading is open in a tab.
      </p>
      <AlertsBoard initial={alerts} />
    </section>
  );
}
