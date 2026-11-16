"use client";

import { ArrowDown, ArrowUp, BellPlus, BellRing, PencilLine, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useAlerts, useLevel, type AlertChange, type NewAlert as AlertInput } from "@/components/alerts-provider";
import { EventImage } from "@/components/market-image";
import { MarketSearch } from "@/components/market-search";
import { useOddsFormat } from "@/components/odds";
import { LevelSlider, LiveStamp, PriceTrack, Ticking } from "@/components/quote";
import { VenueBadge } from "@/components/venue-badge";
import {
  alertName,
  alertPrice,
  CONDITION_TEXT,
  MAX_ALERT_NOTE,
  type AlertBook,
  type AlertCondition,
  type AlertRow,
  type AlertStatus,
} from "@/lib/alerts/model";
import { formatClose, formatStamp, limitUnit } from "@/lib/markets/format";
import type { ListedEvent, Picture, Platform } from "@/lib/markets/types";
import { round4 } from "@/lib/trading/pricing";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const field = `h-10 w-full min-w-0 rounded-md border border-line bg-paper px-3 text-sm text-ink outline-none placeholder:text-muted/80 focus-visible:border-accent ${ring}`;
const plainButton = `h-10 shrink-0 rounded-md border border-line bg-paper px-3.5 text-sm font-medium whitespace-nowrap text-ink hover:border-muted disabled:opacity-50 ${ring}`;
const primaryButton =
  "h-10 shrink-0 rounded-md bg-accent px-4 text-sm font-medium whitespace-nowrap text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50";
// A row's Edit, Cancel and Clear: a square with an icon on a phone, a word beside it.
const rowButton = `relative z-[1] grid h-8 w-8 shrink-0 place-items-center rounded-md border border-line text-xs font-medium text-muted disabled:opacity-50 ${ring}`;

const DIRECTIONS: AlertCondition[] = ["above", "below"];

type Create = (alert: AlertInput) => Promise<string | null>;
type Update = (id: string, change: AlertChange) => Promise<string | null>;
type Remove = (id: string) => Promise<string | null>;

// Where a new alert is set, over the ones already set.
export function AlertsBoard({ initial }: { initial: AlertBook }) {
  const { rows, at, stale, create, update, remove } = useAlerts(initial);
  return (
    <>
      <NewAlert create={create} />
      <AlertList rows={rows} at={at} stale={stale} update={update} remove={remove} />
    </>
  );
}

// The outcome an alert is being set on, with its price when it was picked.
type Picked = {
  platform: Platform;
  eventId: string;
  contractId: string;
  title: string;
  outcome: string | null;
  now: number | null;
  images: Picture[];
  categoryKey: ListedEvent["categoryKey"];
};

// Setting an alert is two steps: find the market, then say where on its price
// scale to be told.
function NewAlert({ create }: { create: Create }) {
  const [market, setMarket] = useState<Picked | null>(null);
  // Once a market has been cleared, the search box takes the focus back.
  const [searchAgain, setSearchAgain] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const level = useLevel();

  return (
    <section aria-labelledby="new-alert-title" className="mt-6 rounded-lg border border-line bg-paper p-4 sm:p-5">
      <h2 id="new-alert-title" className="font-semibold">
        New alert
      </h2>

      {!market ? (
        <div className="mt-3">
          <label htmlFor="alert-market" className="sr-only">
            Market
          </label>
          <MarketSearch
            id="alert-market"
            slash
            autoFocus={searchAgain}
            placeholder="Search Kalshi and Polymarket US for a market"
            prompt="Choose the outcome to watch"
            price={(contract) => level(alertPrice(contract))}
            onChoose={(event, contract) => {
              const repeats = contract.label.toLowerCase() === event.title.toLowerCase();
              setMarket({
                platform: event.platform,
                eventId: event.eventId,
                contractId: contract.id,
                title: event.title,
                outcome: repeats ? null : contract.label,
                now: alertPrice(contract),
                images: contract.image ? [contract.image] : event.images,
                categoryKey: event.categoryKey,
              });
            }}
          />
        </div>
      ) : (
        <>
          <div className="mt-4 flex items-center gap-3">
            <EventImage event={market} className="size-10 rounded-lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-ink" title={market.title}>
                {market.title}
              </p>
              <p className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted">
                <VenueBadge platform={market.platform} short />
                <span className="truncate">
                  {[market.outcome, market.now != null && `YES at ${level(market.now)}`].filter(Boolean).join(" · ")}
                </span>
              </p>
            </div>
            <button
              type="button"
              className={plainButton}
              onClick={() => {
                setMarket(null);
                setSearchAgain(true);
                setDone(null);
              }}
            >
              Change<span className="max-sm:sr-only"> market</span>
            </button>
          </div>
          <LevelForm
            // A fresh form for each market.
            key={`${market.platform}:${market.contractId}`}
            id="alert"
            now={market.now}
            labels={{ save: "Set alert", saving: "Setting" }}
            done={done}
            onChange={() => setDone(null)}
            onSave={async ({ condition, price, note }) => {
              const problem = await create({
                platform: market.platform,
                eventId: market.eventId,
                contractId: market.contractId,
                condition,
                price,
                note,
              });
              // The market stays, ready for a second level on it.
              if (!problem) setDone(`Alert set: ${alertName(market)} ${CONDITION_TEXT[condition].will} ${level(price)}.`);
              return problem;
            }}
          />
        </>
      )}
    </section>
  );
}

// "65", or "65.5" for a level set to a tenth of a cent.
function centsText(price: number) {
  return String(Math.round(price * 1000) / 10);
}

// Where on a market's price scale to be told, and a note for when it happens:
// for a new alert, and for changing one already set. The level is dragged
// along the track or typed. Which way the price has to move to get there
// follows from where it is now, so it is only asked for when there is no price.
function LevelForm({
  id,
  now,
  start,
  labels,
  done = null,
  onSave,
  onChange,
  onCancel,
}: {
  // Tells this form's fields from another's on the page.
  id: string;
  // The market's YES price, or null when the exchange has none.
  now: number | null;
  // An alert's own level and note, when changing it. A new alert starts empty.
  start?: { condition: AlertCondition; price: number; note: string | null };
  labels: { save: string; saving: string };
  // What to say under the fields once saved.
  done?: string | null;
  // Resolves to what went wrong, or null.
  onSave: (alert: AlertChange) => Promise<string | null>;
  onChange?: () => void;
  onCancel?: () => void;
}) {
  // Only asked for when the market has no price to tell the direction from.
  const [chosen, setChosen] = useState<AlertCondition>(start?.condition ?? "above");
  const [priceText, setPriceText] = useState(start ? centsText(start.price) : "");
  const [note, setNote] = useState(start?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const level = useLevel();
  const { format } = useOddsFormat();
  // Levels are typed in cents, or in percent when odds show as a percent.
  const percent = limitUnit(format) === "percent";
  const unit = percent ? "%" : "¢";

  const typed = Number(priceText);
  const target =
    priceText.trim() !== "" && Number.isFinite(typed) && typed > 0 && typed < 100 ? round4(typed / 100) : null;
  const atNow = target != null && now != null && Math.abs(target - now) < 1e-6;
  const condition: AlertCondition = target != null && now != null ? (target > now ? "above" : "below") : chosen;
  const Arrow = condition === "above" ? ArrowUp : ArrowDown;

  function changed() {
    setError(null);
    onChange?.();
  }

  async function submit() {
    if (target == null) return setError(`Enter a level between 0${unit} and 100${unit}, like 65.`);
    if (atNow) return setError(`YES is already at ${level(now)}. Set a level above or below that.`);
    setBusy(true);
    setError(null);
    const problem = await onSave({ condition, price: target, note });
    setBusy(false);
    if (problem) return setError(problem);
    // A new alert's fields clear for the next level. An edit closes.
    if (!start) {
      setPriceText("");
      setNote("");
    }
  }

  let hint: string;
  if (now == null) hint = "This market has no live price yet, so say which way it should move.";
  else if (target == null) {
    hint = priceText.trim() === "" ? "Drag along the track, or type a level." : `Levels run between 0${unit} and 100${unit}.`;
  } else if (atNow) hint = `YES is already at ${level(now)}.`;
  else hint = `${level(Math.abs(target - now))} ${target > now ? "above" : "below"} the price now`;

  return (
    <form
      noValidate
      className="mt-4 grid gap-4"
      onKeyDown={(event) => event.key === "Escape" && onCancel?.()}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <LevelSlider
        now={now}
        value={target}
        format={level}
        onChange={(cents) => {
          setPriceText(String(cents));
          changed();
        }}
      />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label htmlFor={`${id}-price`} className="text-sm text-ink">
          Tell me when YES
          <span className="sr-only"> reaches this level, in {percent ? "percent" : "cents"}</span>
        </label>
        {now == null ? (
          <div
            role="group"
            aria-label="Which way the price moves"
            className="flex h-10 items-center gap-0.5 rounded-md border border-line bg-paper p-0.5"
          >
            {DIRECTIONS.map((direction) => (
              // The two states share no color classes, so neither depends on stylesheet order.
              <button
                key={direction}
                type="button"
                aria-pressed={chosen === direction}
                onClick={() => {
                  setChosen(direction);
                  changed();
                }}
                className={`flex h-full items-center rounded px-2.5 text-sm whitespace-nowrap ${ring} ${
                  chosen === direction ? "bg-ink font-medium text-canvas" : "text-muted hover:text-ink"
                }`}
              >
                {CONDITION_TEXT[direction].will}
              </button>
            ))}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 text-sm font-medium text-ink">
            {target == null || atNow ? (
              "crosses"
            ) : (
              <>
                <Arrow aria-hidden className="size-4 text-muted" />
                {CONDITION_TEXT[condition].will}
              </>
            )}
          </span>
        )}
        <div className="relative w-24">
          <input
            id={`${id}-price`}
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            value={priceText}
            onChange={(change) => {
              setPriceText(change.target.value.replace(/[^\d.]/g, ""));
              changed();
            }}
            placeholder="65"
            aria-describedby={`${id}-price-hint`}
            className={`num ${field} pr-8`}
          />
          <span aria-hidden className="num pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted">
            {unit}
          </span>
        </div>
        <p id={`${id}-price-hint`} aria-live="polite" className="text-sm text-muted">
          {hint}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`${id}-note`} className="sr-only">
          Note (optional)
        </label>
        <input
          id={`${id}-note`}
          value={note}
          maxLength={MAX_ALERT_NOTE}
          autoComplete="off"
          onChange={(change) => {
            setNote(change.target.value);
            changed();
          }}
          placeholder="Add a note for when it goes off, like “take profit?” (optional)"
          className={`${field} flex-1 basis-64`}
        />
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? labels.saving : labels.save}
        </button>
        {onCancel && (
          <button type="button" className={plainButton} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="-mt-1 text-sm text-ask">
          {error}
        </p>
      )}
      {done && !error && (
        <p role="status" className="-mt-1 text-sm text-bid">
          {done}
        </p>
      )}
    </form>
  );
}

const FILTERS: { id: "all" | AlertStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "triggered", label: "Triggered" },
  { id: "canceled", label: "Expired" },
];

function AlertList({
  rows,
  at,
  stale,
  update,
  remove,
}: {
  rows: AlertRow[];
  at: string;
  stale: boolean;
  update: Update;
  remove: Remove;
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = (id: (typeof FILTERS)[number]["id"]) =>
    id === "all" ? rows.length : rows.filter((row) => row.status === id).length;
  const shown = filter === "all" ? rows : rows.filter((row) => row.status === filter);
  // Triggered and expired alerts stay listed until cleared.
  const finished = rows.filter((row) => row.status !== "active");

  async function clear(row: AlertRow) {
    setBusy(row.id);
    setError(null);
    const problem = await remove(row.id);
    setBusy(null);
    if (problem) setError(problem);
  }

  async function clearFinished() {
    setClearing(true);
    setError(null);
    for (const row of finished) {
      const problem = await remove(row.id);
      if (problem) {
        setError(problem);
        break;
      }
    }
    setClearing(false);
  }

  return (
    <section aria-labelledby="alerts-title" className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 id="alerts-title" className="font-semibold">
            Your alerts
          </h2>
          {rows.length > 0 && (
            <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
              {FILTERS.filter((item) => item.id !== "canceled" || count(item.id) > 0 || filter === item.id).map((item) => {
                const active = item.id === filter;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(item.id)}
                    className={`rounded-full border px-2.5 py-0.5 text-sm ${ring} ${
                      active ? "border-ink bg-ink text-canvas" : "border-line text-ink hover:border-accent"
                    }`}
                  >
                    {item.label}{" "}
                    <span className={`num text-xs ${active ? "opacity-75" : "text-muted"}`}>{count(item.id)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <LiveStamp at={at} stale={stale} />
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-md border border-ask/40 px-3 py-2 text-sm text-ask">
          {error}
        </p>
      )}

      {rows.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-line px-6 py-14 text-center">
          <span className="mx-auto grid size-11 place-items-center rounded-full bg-accent/10 text-accent">
            <BellPlus aria-hidden className="size-5" />
          </span>
          <p className="mt-4 font-medium text-ink">No alerts yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            Search for a market above and set the price you want to hear about.
          </p>
        </div>
      ) : (
        <div className="mt-3 rounded-lg border border-line bg-paper">
          {shown.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted">
              No {FILTERS.find((item) => item.id === filter)?.label.toLowerCase()} alerts.
            </p>
          ) : (
            <ul className="divide-y divide-line px-4">
              {shown.map((row) => (
                <AlertEntry
                  key={row.id}
                  row={row}
                  busy={busy === row.id || clearing}
                  onSave={(change) => update(row.id, change)}
                  onRemove={() => void clear(row)}
                />
              ))}
            </ul>
          )}
          {finished.length > 1 && (
            <button
              type="button"
              disabled={clearing}
              onClick={() => void clearFinished()}
              className={`w-full rounded-b-lg border-t border-line py-3 text-sm font-medium text-muted hover:text-ink disabled:opacity-50 ${ring}`}
            >
              {clearing ? "Clearing" : `Clear ${finished.length} finished alerts`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// One alert: its market, its level, and how far the price is from it. The
// whole row opens the market, with its buttons lying over it. Edit opens the
// form under a waiting alert, to move its level or rewrite its note.
function AlertEntry({
  row,
  busy,
  onSave,
  onRemove,
}: {
  row: AlertRow;
  busy: boolean;
  onSave: (change: AlertChange) => Promise<string | null>;
  onRemove: () => void;
}) {
  const level = useLevel();
  const [editing, setEditing] = useState(false);
  const waiting = row.status === "active";
  const triggered = row.status === "triggered";
  const Arrow = row.condition === "above" ? ArrowUp : ArrowDown;
  const gap = row.now == null ? null : Math.abs(row.price - row.now);
  // "Rises above", or "Rose above" once it has.
  const text = CONDITION_TEXT[row.condition][triggered ? "did" : "will"];
  const phrase = text.charAt(0).toUpperCase() + text.slice(1);
  const name = alertName(row);

  return (
    <li
      className={`group relative -mx-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg px-2 py-3.5 ${
        triggered ? "bg-notice-paper/70" : "hover:bg-canvas/50"
      }`}
    >
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
        <EventImage event={row} className="size-10 rounded-lg" />
        <div className="min-w-0 flex-1">
          <Link
            href={row.href}
            prefetch={false}
            title={row.title}
            className={`block truncate font-medium text-ink after:absolute after:inset-0 after:rounded-lg group-hover:underline group-hover:underline-offset-4 ${ring}`}
          >
            {row.title}
          </Link>
          <p className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted">
            <VenueBadge platform={row.platform} short />
            <span className="truncate">
              {row.outcome && `${row.outcome} · `}set {formatClose(row.createdAt)}
            </span>
          </p>
          {row.note && <p className="mt-1 text-sm text-ink/85 italic">“{row.note}”</p>}
        </div>
      </div>

      {/* On a phone this drops under the market, in line with its title. */}
      <div className="flex w-full items-center gap-4 pl-[3.25rem] md:w-auto md:pl-0">
        <div className="min-w-0 flex-1 md:w-48 md:flex-none">
          <p
            className={`flex items-center gap-1 text-sm font-medium whitespace-nowrap ${
              row.status === "canceled" ? "text-muted" : "text-ink"
            }`}
          >
            <Arrow aria-hidden className={`size-4 shrink-0 ${triggered ? "text-notice" : "text-muted"}`} />
            <span className="truncate">
              {phrase} <span className="num">{level(row.price)}</span>
            </span>
          </p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted">
            {triggered ? (
              <>
                <BellRing aria-hidden className="size-3.5 shrink-0 text-notice" />
                <span className="truncate">
                  Triggered{" "}
                  {row.triggeredAt && (
                    <time dateTime={row.triggeredAt} title={`${formatStamp(row.triggeredAt)} ET`}>
                      {row.ago ?? formatStamp(row.triggeredAt)}
                    </time>
                  )}
                  {row.triggeredPrice != null && ` at ${level(row.triggeredPrice)}`}
                </span>
              </>
            ) : !waiting ? (
              <span className="truncate">Expired. The market resolved first.</span>
            ) : !row.open ? (
              <span className="truncate">Market closed, awaiting its result</span>
            ) : (
              <>
                <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-bid" />
                <span className="truncate">
                  <span className="text-bid">Active</span>
                  {gap != null && ` · ${level(gap)} to go`}
                </span>
              </>
            )}
          </p>
        </div>

        <PriceTrack
          className="hidden w-40 shrink-0 lg:block"
          now={row.now}
          from={row.status === "canceled" ? null : row.now}
          to={row.price}
          level={row.price}
          tone={triggered ? "notice" : waiting ? "accent" : "muted"}
        />

        <p className="w-14 shrink-0 text-right">
          <Ticking value={row.now} className="num text-ink">
            {level(row.now)}
          </Ticking>
          <span className="block text-xs text-muted">now</span>
        </p>

        {/* As wide with one button as with two, so the columns line up down the list. */}
        <div className="flex shrink-0 justify-end gap-1.5 md:w-[7.5rem]">
          {waiting && (
            <button
              type="button"
              aria-expanded={editing}
              disabled={busy}
              onClick={() => setEditing((open) => !open)}
              className={`${rowButton} hover:border-muted hover:text-ink aria-expanded:border-muted aria-expanded:text-ink md:w-12`}
            >
              <PencilLine aria-hidden className="size-3.5 md:hidden" />
              <span className="max-md:sr-only">Edit</span>
              <span className="sr-only"> alert on {name}</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onRemove}
            className={`${rowButton} md:w-16 ${waiting ? "hover:border-ask hover:text-ask" : "hover:border-muted hover:text-ink"}`}
          >
            <X aria-hidden className="size-3.5 md:hidden" />
            <span className="max-md:sr-only">{waiting ? "Cancel" : "Clear"}</span>
            <span className="sr-only"> alert on {name}</span>
          </button>
        </div>
      </div>

      {editing && waiting && (
        // Above the row's link, so a click in the form stays in the form.
        <div className="relative z-[1] w-full cursor-default rounded-lg border border-line bg-paper px-4 pb-4">
          <LevelForm
            id={`alert-${row.id}`}
            now={row.now}
            start={row}
            labels={{ save: "Save changes", saving: "Saving" }}
            onCancel={() => setEditing(false)}
            onSave={async (change) => {
              const problem = await onSave(change);
              if (!problem) setEditing(false);
              return problem;
            }}
          />
        </div>
      )}
    </li>
  );
}
