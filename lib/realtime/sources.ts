import "server-only";

import { loadDepth } from "../markets/depth";
import { loadGame } from "../markets/live";
import { loadBoard, loadEvent } from "../markets/load";
import { GONE, type Sources } from "./hub";

// What the live feeds read: the same loaders the pages use, so a price reads
// the same however it arrived.
//
// Kalshi's and Polymarket US's own WebSockets both refuse a connection
// without an API key, and no key is kept on this server. So a feed reads the
// venues' public endpoints, once for everyone following a market.

// A feed sets its own pace, so it reads past the pages' cache: it takes a kept
// answer only if that was read within the last second, by another feed.
const FRESH = 1_000;

export const sources: Sources = {
  async event(topic, fresh) {
    return (await loadEvent(topic.platform, topic.eventId, fresh ? FRESH : undefined)) ?? GONE;
  },

  async depth(topic, fresh) {
    // Only an outcome the event lists reaches the venue. The event is asked
    // just for that, which a kept copy answers.
    const event = await loadEvent(topic.platform, topic.eventId);
    if (!event?.contracts.some((contract) => contract.id === topic.contractId)) return GONE;
    return loadDepth(event, topic.contractId, fresh ? FRESH : undefined);
  },

  async game(topic, fresh) {
    // Polymarket US sends a game's score inside its event, so that is read fresh too.
    const scored = fresh && topic.platform === "polymarketus";
    const event = await loadEvent(topic.platform, topic.eventId, scored ? FRESH : undefined);
    if (!event?.game) return GONE;
    return loadGame(event, fresh ? FRESH : undefined);
  },

  board(topic, fresh) {
    return loadBoard({ ...topic.query, view: "grid" }, fresh ? FRESH : undefined);
  },
};
