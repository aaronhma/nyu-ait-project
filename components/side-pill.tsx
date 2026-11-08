// "YES" in green or "NO" in red: which side of a contract is held or traded.
export function SidePill({ side }: { side: "yes" | "no" }) {
  return (
    <span
      className={`shrink-0 rounded px-1.5 py-px text-[0.6875rem] leading-4 font-semibold tracking-wide uppercase ${
        side === "yes" ? "bg-bid/10 text-bid" : "bg-ask/10 text-ask"
      }`}
    >
      {side}
    </span>
  );
}
