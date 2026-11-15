"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { useLevel } from "@/components/alerts-provider";
import { CONDITION_TEXT, type AlertRow } from "@/lib/alerts/model";

// One alert in a short list: on the dashboard, and under the nav bar's bell.
// One that went off is highlighted, with an arrow for which way the price
// went. The whole row opens its market; `onOpen` runs when it does.
export function AlertItem({ alert, onOpen }: { alert: AlertRow; onOpen?: () => void }) {
  const level = useLevel();
  const triggered = alert.status === "triggered";
  const Arrow = alert.condition === "above" ? ArrowUp : ArrowDown;

  return (
    // Allowed to be narrower than its text, so a long market name is cut short
    // with an ellipsis and never pushes the row wider than its list.
    <li
      className={`relative flex min-w-0 items-center gap-3 rounded-md border px-3 py-2.5 ${
        triggered ? "border-notice/50 bg-notice-paper" : "border-line"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5">
          {triggered && <Arrow aria-hidden className="size-3.5 shrink-0 text-notice" strokeWidth={2.5} />}
          <Link
            href={alert.href}
            prefetch={false}
            title={alert.title}
            onClick={onOpen}
            className="min-w-0 truncate font-medium text-ink after:absolute after:inset-0 after:rounded-md hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {alert.title}
          </Link>
        </p>
        <p className="truncate text-sm text-muted">
          {alert.outcome && `${alert.outcome} · `}
          {CONDITION_TEXT[alert.condition][triggered ? "did" : "will"]}{" "}
          <span className="num text-ink">{level(alert.price)}</span>
          {triggered && alert.ago && ` · ${alert.ago}`}
        </p>
      </div>
      <p className="shrink-0 text-right">
        <span className="num block text-ink">{level(alert.now)}</span>
        <span className="block text-xs text-muted">now</span>
      </p>
    </li>
  );
}
