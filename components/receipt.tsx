"use client";

import {
  ArrowRight,
  Ban,
  Check,
  CircleDollarSign,
  CircleX,
  Clock,
  Coins,
  Copy,
  Info,
  PartyPopper,
  Share,
  Ticket,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Logo } from "@/components/logo";
import { EventImage } from "@/components/market-image";
import { useOdds } from "@/components/odds";
import { formatCount, formatFullDate, formatMoney, formatPnl, formatReturn } from "@/lib/markets/format";
import type { ActivityKind, ActivityRow } from "@/lib/trading/portfolio";

// What a receipt shows: a row of the portfolio's activity, or a position
// still held, which also carries its current price.
export type ReceiptRow = Pick<
  ActivityRow,
  | "id"
  | "verb"
  | "side"
  | "title"
  | "outcome"
  | "href"
  | "images"
  | "categoryKey"
  | "at"
  | "account"
  | "detail"
  | "note"
  | "quantity"
  | "price"
  | "cost"
  | "fees"
  | "amount"
  | "profit"
  | "action"
> & {
  kind: ActivityKind | "position";
  // A position's price per contract now, which values it.
  mark?: number | null;
};

export const HEADLINES: Record<ReceiptRow["kind"], [LucideIcon, string]> = {
  position: [Wallet, "Your position"],
  bought: [Ticket, "You bought"],
  sold: [CircleDollarSign, "You sold"],
  won: [PartyPopper, "You won"],
  lost: [CircleX, "You lost"],
  paid: [Coins, "Paid out"],
  open: [Clock, "Order resting"],
  unfilled: [Ban, "Order not filled"],
};

// Brand colors, the same in both themes. The card's gradient ends on the
// color the buttons sit on, so the two read as one piece.
const CARD = "bg-[linear-gradient(165deg,#15838d_0%,#0c5f68_55%,#08474f_100%)]";
const FOOT = "bg-[#08474f]";
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const ghost = `flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm font-semibold text-white ring-1 ring-white/20 ring-inset hover:bg-white/15 disabled:opacity-60 ${ring}`;
// Left out of the copied image.
const SKIP = "data-capture-skip";

type Line = { label: ReactNode; value: ReactNode };
type Total = { label: string; value: string; struck?: boolean };
type Status = "copied" | "saved" | "linked" | "failed";

const STATUS: Record<Status, string> = {
  copied: "Image copied",
  saved: "Image saved",
  linked: "Link copied",
  failed: "That didn't work. Try again.",
};

// A trade, payout, order or position as a card, like a venue's receipt, that
// can be copied as an image or shared. Mounting it opens it; closing calls
// onClose. On the event's own page, `eventLink` is off, since it would lead back.
export function Receipt({
  row,
  showAccount,
  eventLink = true,
  onClose,
}: {
  row: ReceiptRow;
  showAccount: boolean;
  eventLink?: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const odds = useOdds();
  // Draws the category icon instead of a picture the copy can't read.
  const [plain, setPlain] = useState(false);
  const [copying, setCopying] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), 2200);
    return () => window.clearTimeout(timer);
  }, [status]);

  const [Icon, headline] = HEADLINES[row.kind];
  const title = row.kind === "unfilled" ? `Order ${row.verb.toLowerCase()}` : headline;
  const { lines, total } = describe(row, odds, showAccount);

  async function render() {
    const node = card.current;
    if (!node) throw new Error("No card to draw.");
    const readable = await picturesReadable(node);
    if (!readable) flushSync(() => setPlain(true));
    try {
      // Loaded on first use, so pages use it only when someone copies.
      const { toBlob } = await import("html-to-image");
      const blob = await toBlob(node, {
        pixelRatio: 2,
        filter: (child) => !(child instanceof Element && child.hasAttribute(SKIP)),
        // On screen the buttons continue the card below, so only its top is round.
        style: { borderRadius: "1.5rem" },
      });
      if (!blob) throw new Error("The card did not draw.");
      return blob;
    } finally {
      if (!readable) setPlain(false);
    }
  }

  function copyImage() {
    setStatus(null);
    setCopying(true);
    const image = render();
    image.catch(() => {});
    // The image goes in as a promise, so the clipboard write starts inside
    // the click, as Safari requires.
    const copied =
      typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function"
        ? navigator.clipboard.write([new ClipboardItem({ "image/png": image })])
        : Promise.reject(new Error("No image clipboard."));
    copied
      .then(() => setStatus("copied"))
      .catch(async () => {
        // No clipboard for images: save the file instead.
        try {
          save(await image, `polytrading-${row.kind}-${row.id.slice(0, 8)}.png`);
          setStatus("saved");
        } catch {
          setStatus("failed");
        }
      })
      .finally(() => setCopying(false));
  }

  async function share() {
    setStatus(null);
    const url = new URL(row.href, window.location.origin).href;
    const what = row.outcome ? `${row.side.toUpperCase()} on ${row.outcome} (${row.title})` : `${row.side.toUpperCase()} on ${row.title}`;
    const text = `${title}: ${what}${total ? ` · ${total.label} ${total.value}` : ""}`;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: row.title, text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setStatus("linked");
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus("failed");
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="receipt-title"
      onClose={onClose}
      onClick={(event) => {
        // A click on the dimmed page around the card closes it.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-3xl border-0 bg-transparent p-0 text-white shadow-2xl transition-[opacity,scale] duration-200 ease-out backdrop:bg-black/60 backdrop:backdrop-blur-sm starting:scale-95 starting:opacity-0 motion-reduce:transition-none"
    >
      <div ref={card} className={`relative px-6 pt-5 pb-6 ${CARD}`}>
        <p id="receipt-title" className="flex items-center justify-center gap-2 text-sm font-semibold text-white/85">
          <Icon aria-hidden className="size-4" />
          {title}
        </p>
        <button
          type="button"
          data-capture-skip=""
          aria-label="Close"
          onClick={() => dialog.current?.close()}
          className={`absolute top-3.5 right-3.5 grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/20 ${ring}`}
        >
          <X aria-hidden className="size-4" />
        </button>

        <div className="mt-5 flex flex-col items-center text-center">
          <EventImage
            event={plain ? { images: [], categoryKey: row.categoryKey } : row}
            className="size-16 rounded-2xl shadow-lg"
          />
          <p className="mt-3 text-sm text-white/75">
            {row.side.toUpperCase()}
            {row.outcome && ` · ${row.outcome}`}
          </p>
          <h2 className="mt-1 text-xl leading-tight font-semibold text-balance">{row.title}</h2>
        </div>

        <div aria-hidden className="mt-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-white/20" />
          <Logo white height={20} className="h-5 opacity-55" />
          <span className="h-px flex-1 bg-white/20" />
        </div>

        <dl className="mt-2 text-sm">
          {lines.map((line, index) => (
            <div key={index} className="flex items-center justify-between gap-4 border-b border-white/15 py-3">
              <dt className="flex items-center gap-1.5 text-white/70">{line.label}</dt>
              <dd className="num min-w-0 text-right">{line.value}</dd>
            </div>
          ))}
          {total && (
            <div className="flex items-baseline justify-between gap-4 pt-4">
              <dt className="text-base font-semibold">{total.label}</dt>
              <dd
                className={`num text-3xl font-bold tracking-tight ${total.struck ? "text-white/60 line-through decoration-2" : ""}`}
              >
                {total.value}
              </dd>
            </div>
          )}
        </dl>
      </div>

      <div className={`grid gap-2 px-6 pb-6 ${FOOT}`}>
        {eventLink && (
          <Link
            href={row.href}
            className={`pressable flex h-11 items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-[#08474f] ${ring}`}
          >
            View event
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={copying} onClick={copyImage} className={ghost}>
            {status === "copied" || status === "saved" ? (
              <Check aria-hidden className="size-4" />
            ) : (
              <Copy aria-hidden className="size-4" />
            )}
            {copying ? "Copying…" : "Copy image"}
          </button>
          <button type="button" onClick={() => void share()} className={ghost}>
            {status === "linked" ? <Check aria-hidden className="size-4" /> : <Share aria-hidden className="size-4" />}
            Share
          </button>
        </div>
        <p aria-live="polite" className="min-h-4 text-center text-xs text-white/75">
          {status && STATUS[status]}
        </p>
      </div>
    </dialog>
  );
}

// The rows of the card, and the big figure at the bottom.
function describe(
  row: ReceiptRow,
  odds: (price: number | null) => string,
  showAccount: boolean,
): { lines: Line[]; total: Total | null } {
  const lines: Line[] = [];
  const pending = row.kind === "open" || row.kind === "unfilled";
  const settled = row.kind === "won" || row.kind === "lost" || row.kind === "paid";
  const position = row.kind === "position";
  lines.push({
    label: pending ? "Placed" : settled ? "Settled" : position ? "As of" : "Date",
    value: `${formatFullDate(row.at)} ET`,
  });
  if (showAccount && row.account) lines.push({ label: "Account", value: row.account });

  if (pending) {
    lines.push({ label: "Order", value: row.detail });
    if (row.note) lines.push({ label: "Reason", value: <span className="font-sans">{row.note}</span> });
  } else {
    lines.push({ label: "Contracts", value: `${formatCount(row.quantity)} ${row.side.toUpperCase()}` });
    if (row.kind === "sold") lines.push({ label: "Sold at", value: odds(row.price) });
  }

  if (row.cost != null && row.quantity > 0) {
    // A buy shows its fill; anything closing a position shows what it cost on average.
    const each = row.kind === "bought" ? row.price : row.cost / row.quantity;
    const fees = row.kind === "bought" && row.fees >= 0.005;
    lines.push({
      label: (
        <>
          Cost
          {fees && (
            <span title={`Includes ${formatMoney(row.fees)} in fees`} className="inline-flex">
              <Info aria-hidden className="size-3.5 text-white/60" />
              <span className="sr-only">, includes {formatMoney(row.fees)} in fees</span>
            </span>
          )}
        </>
      ),
      value: (
        <>
          {formatMoney(row.cost)} <span className="text-white/70">@ {odds(each)}</span>
        </>
      ),
    });
  }

  if (position && row.mark != null) {
    lines.push({
      label: "Value",
      value: (
        <>
          {formatMoney(row.quantity * row.mark)} <span className="text-white/70">@ {odds(row.mark)}</span>
        </>
      ),
    });
  }

  if (row.profit != null && (row.kind === "sold" || settled || position)) {
    const profit = row.profit;
    lines.push({
      label: "Profit",
      value: (
        <span className="inline-flex items-center gap-2">
          {formatPnl(profit)}
          {row.cost != null && row.cost > 0 && (
            <span className="rounded border border-white/35 px-1 py-px text-[0.6875rem] leading-4 font-semibold">
              {formatReturn(profit / row.cost)}
            </span>
          )}
        </span>
      ),
    });
  }

  const toWin = formatMoney(row.quantity);
  const total: Total | null =
    row.kind === "bought" || position
      ? { label: "To win", value: toWin }
      : row.kind === "sold"
        ? { label: "Received", value: formatMoney(row.amount) }
        : row.kind === "won" || row.kind === "paid"
          ? { label: "Payout", value: formatMoney(row.amount) }
          : row.kind === "lost"
            ? { label: "To win", value: toWin, struck: true }
            : row.kind === "open" && row.action === "buy"
              ? { label: "To win", value: toWin }
              : row.kind === "open" && row.price != null
                ? { label: "To receive", value: formatMoney(row.quantity * row.price) }
                : null;
  return { lines, total };
}

// The copy draws pictures from their own sites, which only works where the
// site allows it (Kalshi does; Polymarket does not).
async function picturesReadable(node: HTMLElement) {
  const sources = [...node.querySelectorAll("img")]
    .filter((image) => image.checkVisibility?.() ?? true)
    .map((image) => image.currentSrc || image.src);
  const results = await Promise.all(
    sources.map((src) =>
      fetch(src, { mode: "cors" }).then(
        (response) => response.ok,
        () => false,
      ),
    ),
  );
  return results.every(Boolean);
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
