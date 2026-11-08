import { describe, expect, it } from "vitest";
import { formatCents, formatChance, formatOdds, formatReturn, formatVolume, limitUnit } from "./format";
import {
  categoryKey,
  chanceOf,
  interleave,
  matchesQuery,
  parseKalshiEvent,
  parseKalshiSearch,
  parsePolymarketEvent,
  picturesOf,
  withPictures,
} from "./model";
import { isEventId, marketPath, parseBoardQuery } from "./query";

describe("prices", () => {
  it("prints cents and a whole-number chance", () => {
    expect(formatCents(0.56)).toBe("56¢");
    expect(formatCents(0.231)).toBe("23.1¢");
    expect(formatCents(null)).toBe("—");
    expect(formatChance(0.556)).toBe("56%");
    expect(formatVolume(7_418_544)).toBe("7.4M");
    expect(formatReturn(0.1071)).toBe("+10.7%");
    expect(formatReturn(-0.03)).toBe("−3%");
    expect(formatReturn(0.0001)).toBe("0%");
  });

  it("prints a price in each odds format", () => {
    expect(formatOdds(0.635, "percent")).toBe("63.5%");
    expect(formatOdds(0.56, "price")).toBe("56¢");
    expect(formatOdds(0.63, "decimal")).toBe("1.59");
    expect(formatOdds(0.5, "decimal")).toBe("2.00");
    expect(formatOdds(0.001, "decimal")).toBe("1,000.00");
    expect(formatOdds(0, "decimal")).toBe("—");
    expect(formatOdds(null, "percent")).toBe("—");
    // Limits are typed in percent or cents, never decimal odds.
    expect(limitUnit("percent")).toBe("percent");
    expect(limitUnit("decimal")).toBe("price");
  });

  it("uses the last price, then the middle of the quote", () => {
    expect(chanceOf({ yesBid: 0.55, yesAsk: 0.57, last: 0.56 })).toBe(0.56);
    expect(chanceOf({ yesBid: 0.26, yesAsk: 0.3, last: 0 })).toBeCloseTo(0.28);
    expect(chanceOf({ yesBid: null, yesAsk: null, last: null })).toBeNull();
  });
});

describe("kalshi events", () => {
  it("keeps the event ticker and the leading yes price", () => {
    const [event] = parseKalshiSearch({
      current_page: [
        {
          event_ticker: "KXNBAGAME-26NOV08MIASAC",
          event_title: "Miami vs Sacramento",
          category: "Sports",
          series_ticker: "KXNBAGAME",
          recent_volume: 1840,
          markets: [
            {
              ticker: "KXNBAGAME-26NOV08MIASAC-SAC",
              yes_subtitle: "Sacramento",
              yes_bid_dollars: "0.2600",
              yes_ask_dollars: "0.3000",
              last_price_dollars: "0.3100",
              volume: 70,
              close_ts: "2026-11-11T02:00:00Z",
            },
            {
              ticker: "KXNBAGAME-26NOV08MIASAC-MIA",
              yes_subtitle: "Miami",
              yes_bid_dollars: "0.7300",
              yes_ask_dollars: "0.7600",
              last_price_dollars: "0.7800",
              volume: 14,
              close_ts: "2026-11-11T02:00:00Z",
              result: "",
            },
          ],
        },
      ],
    });

    expect(event?.eventId).toBe("KXNBAGAME-26NOV08MIASAC");
    expect(event?.href).toBe("/markets/kalshi/KXNBAGAME-26NOV08MIASAC");
    expect(event?.subtitle).toBe("Miami");
    expect(event?.chance).toBe(0.78);
    expect(pickLeadFromSearch()).toBe("72° or above");
    expect(event?.volume).toBe(1840);
    expect(event?.categoryKey).toBe("sports");
  });

  it("reads a single event from the trade API and skips settled contracts", () => {
    const event = parseKalshiEvent({
      event: {
        event_ticker: "KXFEDDECISION-26DEC",
        title: "Fed decision in December?",
        category: "Economics",
        series_ticker: "KXFEDDECISION",
        markets: [
          {
            ticker: "KXFEDDECISION-26DEC-H",
            yes_sub_title: "Hold",
            status: "active",
            yes_bid_dollars: "0.7100",
            yes_ask_dollars: "0.7300",
            last_price_dollars: "0.7200",
            volume_24h_fp: "1200.00",
            open_interest_fp: "400.00",
          },
          {
            ticker: "KXFEDDECISION-26DEC-C",
            yes_sub_title: "Cut",
            status: "finalized",
            result: "no",
            yes_bid: 0,
            yes_ask: 100,
          },
        ],
      },
    });

    expect(event?.open).toBe(true);
    expect(event?.contracts.find((contract) => contract.id.endsWith("-C"))?.open).toBe(false);
    expect(event?.yesBid).toBe(0.71);
    expect(event?.categoryKey).toBe("economics");
  });

  it("drops combo events", () => {
    expect(
      parseKalshiSearch({
        current_page: [
          {
            event_ticker: "KXMVECROSSCATEGORY-ABC",
            event_title: "Combo",
            markets: [{ ticker: "KXMVECROSSCATEGORY-ABC-1", yes_bid_dollars: "0.4000" }],
          },
        ],
      }),
    ).toEqual([]);
  });
});

describe("polymarket events", () => {
  it("uses the numeric event id", () => {
    const event = parsePolymarketEvent({
      event: {
        id: "122355",
        title: "Fed Decision in December",
        category: "macro",
        seriesSlug: "fed",
        markets: [
          {
            slug: "fed-hold",
            title: "Hold",
            active: true,
            closed: false,
            status: "MARKET_STATUS_OPEN",
            bestBidQuote: { value: "0.6100", currency: "USD" },
            bestAskQuote: { value: "0.6300", currency: "USD" },
          },
        ],
      },
    });

    expect(event?.href).toBe("/markets/polymarketus/122355");
    expect(event?.subtitle).toBe("Hold");
    expect(event?.yesBid).toBe(0.61);
    expect(event?.chance).toBeCloseTo(0.62);
    expect(event?.categoryKey).toBe("economics");
    expect(event && matchesQuery(event, "fed")).toBe(true);
    expect(event && matchesQuery(event, "coria")).toBe(false);
    const implied = parsePolymarketEvent({
      id: 124116,
      title: "Fed Funds Rate at the End of 2027?",
      category: "macro",
      markets: [
        {
          slug: "above-325",
          title: "3.25% Or Above",
          active: true,
          outcomes: ["Yes", "No"],
          outcomePrices: ["0.6400", "0.3600"],
        },
      ],
    });
    expect(implied?.chance).toBe(0.64);
    expect(implied?.yesBid).toBeNull();
  });

  it("does not treat a name that starts with the same letters as a match", () => {
    const event = parsePolymarketEvent({
      id: 9,
      title: "Federico Coria vs Valerio Aboian",
      category: "sports",
      markets: [
        {
          slug: "coria",
          title: "Federico Coria",
          active: true,
          bestBidQuote: { value: "0.4600" },
          bestAskQuote: { value: "0.4700" },
        },
      ],
    });
    expect(event && matchesQuery(event, "fed")).toBe(false);
    expect(event && matchesQuery(event, "coria")).toBe(true);
  });
});

describe("settlement and ticks", () => {
  it("reads Kalshi results and price bands", () => {
    const event = parseKalshiEvent({
      event: {
        event_ticker: "KXHIGHNY-26NOV05",
        title: "Highest temperature in NYC",
        markets: [
          {
            ticker: "KXHIGHNY-26NOV05-T60",
            status: "finalized",
            result: "yes",
            price_ranges: [
              { start: "0.0000", end: "0.1000", step: "0.0010" },
              { start: "0.1000", end: "0.9000", step: "0.0100" },
              { start: "0.9000", end: "1.0000", step: "0.0010" },
            ],
          },
          { ticker: "KXHIGHNY-26NOV05-T72", status: "finalized", result: "no" },
          { ticker: "KXHIGHNY-26NOV05-T80", status: "active", yes_bid_dollars: "0.0100" },
        ],
      },
    });
    const byId = new Map(event?.contracts.map((contract) => [contract.id, contract]));
    expect(byId.get("KXHIGHNY-26NOV05-T60")?.settlement).toBe(1);
    expect(byId.get("KXHIGHNY-26NOV05-T60")?.ticks.map((tick) => tick.step)).toEqual([0.001, 0.01, 0.001]);
    expect(byId.get("KXHIGHNY-26NOV05-T72")?.settlement).toBe(0);
    expect(byId.get("KXHIGHNY-26NOV05-T80")?.settlement).toBeNull();
    expect(byId.get("KXHIGHNY-26NOV05-T80")?.ticks).toEqual([{ start: 0, end: 1, step: 0.01 }]);
  });

  it("reads Polymarket settlement from the YES side, even when the labels are flipped", () => {
    // A real resolved market: Polymarket's settlement endpoint reports 1 (YES won),
    // but `outcomes` lists "No" first, so looking prices up by label says YES lost.
    const event = parsePolymarketEvent({
      id: 610035,
      title: "Bitcoin low in 2026",
      markets: [
        {
          slug: "cpc-btc-hitprice-low-yr-12-31-2026-75k",
          title: "Below $75,000.00",
          status: "MARKET_STATUS_RESOLVED",
          closed: true,
          active: false,
          orderPriceMinTickSize: 0.001,
          outcomes: '["No","Yes"]',
          outcomePrices: '["1","0"]',
          marketSides: [
            { description: "Yes", long: true, price: "1" },
            { description: "No", long: false, price: "0" },
          ],
        },
      ],
    });
    const [contract] = event?.contracts ?? [];
    expect(contract?.settlement).toBe(1);
    expect(contract?.last).toBe(1);
    expect(contract?.open).toBe(false);
    expect(contract?.ticks).toEqual([{ start: 0, end: 1, step: 0.001 }]);
  });
});

describe("pictures", () => {
  const KALSHI = "https://assets.kalshi.com";

  it("reads Kalshi artwork and outcome pictures from search, with dark versions", () => {
    const [event] = parseKalshiSearch({
      current_page: [
        {
          event_ticker: "KXNBAGAME-26NOV08SASOKC",
          event_title: "San Antonio vs Oklahoma City",
          series_ticker: "KXNBAGAME",
          product_metadata: { image_url: `${KALSHI}/series-images-webp/KXNBAGAME.webp?v=1` },
          markets: [
            {
              ticker: "KXNBAGAME-26NOV08SASOKC-SAS",
              yes_bid_dollars: "0.4000",
              image_url_light_mode: `${KALSHI}/structured_targets/NBA_SAS_Official_Light.webp`,
              image_url_dark_mode: `${KALSHI}/structured_targets/NBA_SAS_Official_Dark.webp`,
            },
            {
              ticker: "KXNBAGAME-26NOV08SASOKC-OKC",
              yes_bid_dollars: "0.5800",
              image_url_light_mode: `${KALSHI}/structured_targets/NBA_OKC.webp`,
              image_url_dark_mode: `${KALSHI}/structured_targets/NBA_OKC.webp`,
            },
            // Not https, so not shown.
            { ticker: "KXNBAGAME-26NOV08SASOKC-TIE", image_url_light_mode: "javascript:alert(1)" },
          ],
        },
      ],
    });
    const byId = new Map(event?.contracts.map((contract) => [contract.id, contract.image]));

    expect(event?.images).toEqual([{ src: `${KALSHI}/series-images-webp/KXNBAGAME.webp?v=1`, dark: null }]);
    expect(byId.get("KXNBAGAME-26NOV08SASOKC-SAS")).toEqual({
      src: `${KALSHI}/structured_targets/NBA_SAS_Official_Light.webp`,
      dark: `${KALSHI}/structured_targets/NBA_SAS_Official_Dark.webp`,
    });
    // The same picture for both themes is not a dark version.
    expect(byId.get("KXNBAGAME-26NOV08SASOKC-OKC")?.dark).toBeNull();
    expect(byId.get("KXNBAGAME-26NOV08SASOKC-TIE")).toBeNull();
  });

  it("gives a Kalshi trade API event its series artwork, then borrows search's pictures", () => {
    const event = parseKalshiEvent({
      event: {
        event_ticker: "KXFEDCHAIR-27",
        title: "Who will chair the Fed?",
        series_ticker: "KXFEDCHAIR",
        markets: [
          { ticker: "KXFEDCHAIR-27-KH", yes_sub_title: "Kevin Hassett", yes_bid_dollars: "0.4000" },
          { ticker: "KXFEDCHAIR-27-KW", yes_sub_title: "Kevin Warsh", yes_bid_dollars: "0.3000" },
        ],
      },
    });
    expect(event?.images).toEqual([{ src: `${KALSHI}/series-images-webp/KXFEDCHAIR.webp`, dark: null }]);
    expect(event?.contracts.every((contract) => contract.image == null)).toBe(true);

    const [listed] = parseKalshiSearch({
      current_page: [
        {
          event_ticker: "KXFEDCHAIR-27",
          event_title: "Who will chair the Fed?",
          product_metadata: { custom_image_url: "https://kalshi-public-docs.s3.amazonaws.com/override.webp" },
          markets: [
            { ticker: "KXFEDCHAIR-27-KH", image_url_light_mode: `${KALSHI}/market-images/KXFEDCHAIR-27-KH.png` },
            { ticker: "KXFEDCHAIR-27-KW" },
          ],
        },
      ],
    });
    const merged = event && listed ? withPictures(event, picturesOf(listed)) : null;
    const byId = new Map(merged?.contracts.map((contract) => [contract.id, contract]));

    // The override beats the series artwork.
    expect(merged?.images[0]?.src).toBe("https://kalshi-public-docs.s3.amazonaws.com/override.webp");
    expect(byId.get("KXFEDCHAIR-27-KH")?.image?.src).toBe(`${KALSHI}/market-images/KXFEDCHAIR-27-KH.png`);
    expect(byId.get("KXFEDCHAIR-27-KW")?.image).toBeNull();
    // Prices still come from the trade API.
    expect(byId.get("KXFEDCHAIR-27-KH")?.yesBid).toBe(0.4);
    expect(event && withPictures(event, null)).toBe(event);
  });

  it("reads Polymarket artwork, outcome pictures, and a game's two team logos", () => {
    const futures = parsePolymarketEvent({
      id: 17730,
      title: "2027 Pro Football Champion",
      image: "https://static.polymarket.us/images/super-bowl-winner.png",
      teams: [{ logo: "https://x.test/ARI.png" }, { logo: "https://x.test/ATL.png" }, { logo: "https://x.test/BAL.png" }],
      markets: [
        {
          slug: "bills",
          title: "Buffalo Bills",
          active: true,
          image: "https://polymarket-upload.s3.us-east-2.amazonaws.com/us-logos/NFL/Bills.png",
          bestBidQuote: { value: "0.1500" },
        },
      ],
    });
    expect(futures?.images).toEqual([{ src: "https://static.polymarket.us/images/super-bowl-winner.png", dark: null }]);
    expect(futures?.contracts[0]?.image?.src).toBe(
      "https://polymarket-upload.s3.us-east-2.amazonaws.com/us-logos/NFL/Bills.png",
    );

    const game = parsePolymarketEvent({
      id: 244814,
      title: "Brisbane Bullets vs. Tasmania JackJumpers",
      teams: [{ logo: "https://x.test/bri.png" }, { logo: "https://x.test/tas.png" }],
      markets: [
        {
          slug: "bri-tas",
          active: true,
          bestBidQuote: { value: "0.5500" },
          marketSides: [
            { long: true, description: "Brisbane Bullets", team: { logo: "https://x.test/bri.png" } },
            { long: false, description: "Tasmania JackJumpers", team: { logo: "https://x.test/tas.png" } },
          ],
        },
      ],
    });
    expect(game?.images.map((image) => image.src)).toEqual(["https://x.test/bri.png", "https://x.test/tas.png"]);
    // The YES side's team stands for the outcome.
    expect(game?.contracts[0]?.label).toBe("Brisbane Bullets");
    expect(game?.contracts[0]?.image?.src).toBe("https://x.test/bri.png");

    const bare = parsePolymarketEvent({ id: 1, title: "GTA VI by June?", markets: [{ slug: "gta", active: true }] });
    expect(bare?.images).toEqual([]);
    expect(bare?.contracts[0]?.image).toBeNull();
  });
});

function pickLeadFromSearch() {
  const [event] = parseKalshiSearch({
    current_page: [
      {
        event_ticker: "KXHIGHNY-26NOV05",
        event_title: "Highest temperature in NYC",
        category: "Climate and Weather",
        markets: [
          {
            ticker: "KXHIGHNY-26NOV05-T60",
            yes_subtitle: "60° or above",
            yes_bid_dollars: "0.9900",
            yes_ask_dollars: "1.0000",
            last_price_dollars: "0.9900",
          },
          {
            ticker: "KXHIGHNY-26NOV05-T72",
            yes_subtitle: "72° or above",
            yes_bid_dollars: "0.5400",
            yes_ask_dollars: "0.5600",
            last_price_dollars: "0.5500",
          },
        ],
      },
    ],
  });
  return event?.subtitle;
}

describe("board query", () => {
  it("rejects unknown filters and unsafe ids", () => {
    expect(parseBoardQuery({ q: "  Fed  ", venue: "nope", category: "sports" })).toEqual({
      q: "Fed",
      venue: "all",
      category: "sports",
      sort: "volume",
      page: 1,
      view: "grid",
    });
    expect(parseBoardQuery({ sort: "closing", page: "99", view: "list" })).toMatchObject({
      sort: "closing",
      page: 5,
      view: "list",
    });
    expect(isEventId("polymarketus", "122355")).toBe(true);
    expect(isEventId("polymarketus", "fed-decision")).toBe(false);
    expect(isEventId("kalshi", "KXHIGHNY-26OCT28")).toBe(true);
    expect(isEventId("kalshi", "../etc")).toBe(false);
    expect(marketPath("kalshi", "KXHIGHNY-26OCT28")).toBe("/markets/kalshi/KXHIGHNY-26OCT28");
    expect(categoryKey("Climate and Weather")).toBe("climate");
    expect(interleave(["a"], ["b", "c"])).toEqual(["a", "b", "c"]);
  });
});
