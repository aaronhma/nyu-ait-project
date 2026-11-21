import type { Board, Contract, ListedEvent, LiveScore } from "../markets/types";

// What the live feed sends once a browser has an event: only what moved.
//
// Most of an event never changes while it trades: its title, its rules, its
// pictures. What moves is each outcome's quote, the headline quote worked out
// from them, and a game's score. Those travel as a small change to apply. When
// anything else differs (an outcome closes, the order they are listed in
// changes), the whole event is sent again.

// The fields of an outcome that move with the market.
const QUOTE_FIELDS = ["yesBid", "yesAsk", "last", "previous", "volume", "openInterest"] as const;
export type ContractQuote = Pick<Contract, "id" | (typeof QUOTE_FIELDS)[number]>;

// The event's own quote: its lead outcome's, and the volume across all of them.
const HEAD_FIELDS = ["yesBid", "yesAsk", "chance", "volume"] as const;
export type EventHead = Pick<ListedEvent, (typeof HEAD_FIELDS)[number]>;

export type EventChange =
  | { type: "event"; event: ListedEvent }
  // `quotes` lists only the outcomes that moved. `score` is left out when the
  // score did not change.
  | { type: "quotes"; head: EventHead; quotes: ContractQuote[]; score?: LiveScore | null };

export type BoardChange =
  | { type: "board"; board: Board }
  // The events that moved, each by its key on the board.
  | { type: "events"; changes: { key: string; change: EventChange }[] };

export function eventKey(event: Pick<ListedEvent, "platform" | "eventId">) {
  return `${event.platform}:${event.eventId}`;
}

// What to send a browser that has `previous` so it ends up with `next`. Null
// when nothing changed. A browser with nothing yet is sent the whole event.
export function diffEvent(previous: ListedEvent | null, next: ListedEvent): EventChange | null {
  if (!previous || rest(previous) !== rest(next)) return { type: "event", event: next };

  // The same outcomes in the same order, or the events would differ above.
  const quotes = next.contracts.flatMap((contract, index) =>
    same(previous.contracts[index], contract, QUOTE_FIELDS) ? [] : [pick(contract, ["id", ...QUOTE_FIELDS])],
  );
  const scored = !equal(previous.game?.score, next.game?.score);
  if (quotes.length === 0 && !scored && same(previous, next, HEAD_FIELDS)) return null;

  const change: EventChange = { type: "quotes", head: pick(next, HEAD_FIELDS), quotes };
  if (scored) change.score = next.game?.score ?? null;
  return change;
}

export function applyEventChange(event: ListedEvent, change: EventChange): ListedEvent {
  if (change.type === "event") return change.event;
  const moved = new Map(change.quotes.map((quote) => [quote.id, quote]));
  return {
    ...event,
    ...change.head,
    game: event.game && change.score !== undefined ? { ...event.game, score: change.score } : event.game,
    contracts:
      moved.size === 0
        ? event.contracts
        : event.contracts.map((contract) => {
            const quote = moved.get(contract.id);
            return quote ? { ...contract, ...quote } : contract;
          }),
  };
}

// The same for a whole board. Its events are diffed one by one while the
// board lists the same events in the same order; otherwise it is sent again.
export function diffBoard(previous: Board | null, next: Board): BoardChange | null {
  if (!previous || outline(previous) !== outline(next)) return { type: "board", board: next };
  const changes = next.events.flatMap((event, index) => {
    const change = diffEvent(previous.events[index], event);
    return change ? [{ key: eventKey(event), change }] : [];
  });
  return changes.length > 0 ? { type: "events", changes } : null;
}

// `at` is when the server read the board, which a whole board carries itself.
export function applyBoardChange(board: Board, change: BoardChange, at: string): Board {
  if (change.type === "board") return change.board;
  const moved = new Map(change.changes.map((item) => [item.key, item.change]));
  return {
    ...board,
    fetchedAt: at,
    events: board.events.map((event) => {
      const eventChange = moved.get(eventKey(event));
      return eventChange ? applyEventChange(event, eventChange) : event;
    }),
  };
}

// Everything about an event that is not sent as a change, as text to compare.
function rest(event: ListedEvent) {
  return JSON.stringify({
    ...event,
    ...blank(HEAD_FIELDS),
    game: event.game && { ...event.game, score: null },
    contracts: event.contracts.map((contract) => ({ ...contract, ...blank(QUOTE_FIELDS) })),
  });
}

// Which events a board lists, in order, and what it says about itself.
function outline(board: Board) {
  return JSON.stringify([board.events.map(eventKey), board.errors, board.hasMore]);
}

function blank<K extends string>(keys: readonly K[]) {
  return Object.fromEntries(keys.map((key) => [key, null])) as Record<K, null>;
}

function pick<T, K extends keyof T>(source: T, keys: readonly K[]) {
  return Object.fromEntries(keys.map((key) => [key, source[key]])) as Pick<T, K>;
}

function same<T, K extends keyof T>(left: T, right: T, keys: readonly K[]) {
  return keys.every((key) => left[key] === right[key]);
}

function equal(left: unknown, right: unknown) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}
