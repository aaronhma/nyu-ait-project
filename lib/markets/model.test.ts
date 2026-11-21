import { describe, expect, it } from "vitest";
import { formatCents, formatChance, formatOdds, formatReturn, formatVolume, limitUnit } from "./format";
import {
  categoryKey,
  chanceOf,
  chartMark,
  bySeries,
  interleave,
  markOf,
  matchSeries,
  midOf,
  parseKalshiEvent,
  parseKalshiEvents,
  parseKalshiSearch,
  parseKalshiSeries,
  parsePolymarketEvent,
  parsePolymarketSeries,
  picturesOf,
  rankSearch,
  resolutionOf,
  withPictures,
} from "./model";
import { boardHref, boardQueryOf, isEventId, marketPath, parseBoardQuery } from "./query";
import type { ListedEvent } from "./types";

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

  it("charts the middle of the quote, which trades on either side of it do not move", () => {
    expect(midOf({ yesBid: 0.55, yesAsk: 0.56 })).toBe(0.555);
    // Kalshi sends 0 and $1 for an empty side, which is no quote at all.
    expect(midOf({ yesBid: 0, yesAsk: 0.3 })).toBeNull();
    expect(midOf({ yesBid: 0.4, yesAsk: 1 })).toBeNull();
    expect(midOf({ yesBid: 0.4, yesAsk: null })).toBeNull();

    const quote = { yesBid: 0.55, yesAsk: 0.56, last: 0.56, settlement: null };
    expect(markOf(quote)).toBe(0.555);
    expect(markOf({ ...quote, last: 0.55 })).toBe(0.555);
    // With a side empty, the last trade. Once resolved, what YES paid.
    expect(markOf({ ...quote, yesAsk: 1 })).toBe(0.56);
    expect(markOf({ ...quote, settlement: 1 })).toBe(1);
  });

  it("ends a chart at the kind of price its venue's history is made of", () => {
    const quote = { yesBid: 0.151, yesAsk: 0.158, last: null, settlement: null };
    expect(chartMark("kalshi", quote)).toBe(0.1545);
    // Polymarket US publishes its ask to the cent, or its bid when nobody is offering.
    expect(chartMark("polymarketus", quote)).toBe(0.16);
    expect(chartMark("polymarketus", { ...quote, yesAsk: null })).toBe(0.15);
    expect(chartMark("polymarketus", { ...quote, settlement: 0 })).toBe(0);
    expect(chartMark("polymarketus", { yesBid: null, yesAsk: null, last: 0.4, settlement: null })).toBe(0.4);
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

  it("files an event under its tags and its teams' names", () => {
    const event = parsePolymarketEvent({
      id: 283487,
      title: "LA Lakers vs. NO Pelicans",
      category: "sports",
      tags: [{ label: "NBA" }, { label: "Basketball" }, { label: "NBA" }, { slug: "unlabelled" }],
      teams: [
        { name: "Los Angeles Lakers", alias: "Los Angeles Lakers" },
        { name: "New Orleans Pelicans", alias: "" },
      ],
      markets: [{ slug: "lal-no", active: true }],
    });
    expect(event?.tags).toEqual(["NBA", "Basketball", "Los Angeles Lakers", "New Orleans Pelicans"]);
  });
});

describe("search", () => {
  const kalshi = (id: string, title: string, outcomes: string[] = ["Yes"], more: Record<string, unknown> = {}) =>
    parseKalshiSearch({
      current_page: [
        {
          event_ticker: id,
          event_title: title,
          category: "Sports",
          markets: outcomes.map((label, index) => ({ ticker: `${id}-${index}`, yes_subtitle: label, status: "active" })),
          ...more,
        },
      ],
    })[0];
  const polymarket = (id: number, title: string, outcomes: string[] = ["Yes"], more: Record<string, unknown> = {}) =>
    parsePolymarketEvent({
      id,
      title,
      category: "sports",
      markets: outcomes.map((label, index) => ({ slug: `m${id}-${index}`, title: label, active: true })),
      ...more,
    }) as ListedEvent;
  const found = (events: ListedEvent[]) => ({ found: events, series: [] });
  const none = found([]);
  const titles = (events: ListedEvent[]) => events.map((event) => `${event.platform}: ${event.title}`);

  it("lists title matches first, then outcome matches, with the venues taking turns", () => {
    const ranked = rankSearch(
      "lakers",
      found([
        kalshi("KXNBA-27", "NBA Champion", ["SA Spurs", "LA Lakers"]),
        kalshi("KXNBAGAME-1", "UTA Jazz vs LA Lakers"),
        // Kalshi found this one by a nickname it does not list.
        kalshi("KXNCAAMB-1", "Mercyhurst vs Western Illinois", ["Mercyhurst", "Western Illinois"]),
        kalshi("KXNBAWINS-27LAL", "NBA: LA Lakers Total Wins"),
      ]),
      found([
        polymarket(1, "Roosevelt (W) vs. Northern Illinois (W)", ["Lakers"]),
        polymarket(2, "LA Lakers vs. NO Pelicans"),
        polymarket(3, "LA Lakers vs. HOU Rockets"),
        polymarket(4, "LA Lakers vs. SA Spurs"),
      ]),
    );
    expect(titles(ranked)).toEqual([
      "kalshi: UTA Jazz vs LA Lakers",
      "polymarketus: LA Lakers vs. NO Pelicans",
      "kalshi: NBA: LA Lakers Total Wins",
      "polymarketus: LA Lakers vs. HOU Rockets",
      "polymarketus: LA Lakers vs. SA Spurs",
      "kalshi: NBA Champion",
      "polymarketus: Roosevelt (W) vs. Northern Illinois (W)",
      "kalshi: Mercyhurst vs Western Illinois",
    ]);
  });

  it("drops Polymarket results that miss a word, or only sound like one", () => {
    const ranked = rankSearch(
      "taylor swift",
      none,
      found([
        // Both words, in two of its outcomes: kept, after the title that has them.
        polymarket(1, "Week 11 Rushing Yards Leader", ["D'Andre Swift", "Jonathan Taylor Jr."]),
        polymarket(2, "Week 11 RB Rushing TDs Leader", ["D'Andre Swift"]),
        polymarket(3, "Taylor Swift Number of Chiefs Games Attended"),
      ]),
    );
    expect(titles(ranked)).toEqual([
      "polymarketus: Taylor Swift Number of Chiefs Games Attended",
      "polymarketus: Week 11 Rushing Yards Leader",
    ]);
    expect(rankSearch("recession", none, found([polymarket(4, "Mike Evans Regular Season Receptions")]))).toEqual([]);
    expect(rankSearch("  ", none, found([polymarket(5, "Anything")]))).toEqual([]);
  });

  it("puts a word found whole before one that only starts a longer word", () => {
    const fed = polymarket(1, "Fed Decision in December");
    const tagged = polymarket(2, "Jerome Powell Announced Out?", ["Yes"], { tags: [{ label: "Fed" }] });
    const federico = polymarket(3, "Federico Coria vs Valerio Aboian", ["Federico Coria"]);
    // "Federico" starts with "fed", so it is listed, after everything about the Fed.
    expect(rankSearch("fed", none, found([federico, tagged, fed]))).toEqual([fed, tagged, federico]);
    // A search is read while it is typed.
    expect(rankSearch("fede", none, found([federico, fed]))).toEqual([federico]);
    expect(rankSearch("presid", none, found([polymarket(4, "2028 Presidential Election Winner")]))).toHaveLength(1);
    expect(rankSearch("coria", none, found([federico, fed]))).toEqual([federico]);

    const bitcoin = polymarket(5, "When will Bitcoin hit $150k?");
    expect(rankSearch("bitc", none, found([bitcoin]))).toEqual([bitcoin]);
    // A plural finds its singular.
    const cut = polymarket(6, "Fed Rate Cut in 2026?");
    expect(rankSearch("rate cuts", none, found([cut, bitcoin]))).toEqual([cut]);
    // One letter does not start a word: it would start half of them.
    expect(rankSearch("b", none, found([bitcoin]))).toEqual([]);
  });

  it("reads a number apart from the letters beside it", () => {
    const quarter = polymarket(1, "BTC Up or Down 15m");
    const house = polymarket(2, "CA-15 House Election Margin of Victory");
    const hit = polymarket(3, "When will Bitcoin hit $150k?");
    // "15" is whole in "15m" and "CA-15", and only the start of "150".
    expect(rankSearch("15", none, found([hit, quarter, house]))).toEqual([quarter, house, hit]);
    expect(rankSearch("15m", none, found([hit, quarter, house]))).toEqual([quarter]);
    expect(rankSearch("btc15m", none, found([hit, quarter, house]))).toEqual([quarter]);
    expect(rankSearch("$150K", none, found([hit, quarter]))).toEqual([hit]);
  });

  it("finds an event by its tags, and reads past accents and punctuation", () => {
    const hourly = polymarket(1, "BTC Price at 3:00PM ET", ["$59,700 or above"], { tags: [{ label: "Bitcoin" }] });
    const yearly = polymarket(2, "Bitcoin price at the end of 2026?");
    expect(rankSearch("bitcoin", none, found([hourly, yearly]))).toEqual([yearly, hourly]);

    const nyc = kalshi("KXHIGHNY-26NOV21", "Highest temperature in New York City today?", ["64° to 65°"], {
      category: "Climate and Weather",
      series_title: "Highest temperature in NYC",
    });
    const elsewhere = kalshi("KXRAIN-26NOV21", "Where will it rain today?", ["San Francisco"]);
    // Its series' name says "NYC", and its category "Weather".
    expect(rankSearch("nyc weather", found([elsewhere, nyc]), none)).toEqual([nyc, elsewhere]);

    const show = polymarket(3, "Halftime Show Performers", ["Beyoncé", "Jay-Z"]);
    expect(rankSearch("BEYONCE jay-z", none, found([show]))).toEqual([show]);
    expect(rankSearch("lakers vs. spurs", none, found([polymarket(4, "LA Lakers vs SA Spurs")]))).toHaveLength(1);
  });

  it("leads each venue's turn with the series a search names", () => {
    const doge = kalshi("KXDOGE15M-1", "DOGE 15 min · $0.05 target");
    const catalog = parseKalshiSeries({
      series: [
        { ticker: "KXETH15M", title: "ETH 15 min", category: "Crypto", tags: ["Ethereum"], volume_fp: "2201768209.00" },
        { ticker: "KXBTC15M", title: "BTC 15 min", category: "Crypto", tags: ["Bitcoin"], volume_fp: "37457497389.00" },
      ],
    });
    // Kalshi's site names an event and its markets by `ticker` and
    // `ticker_name`, and sends the events of several series in order of time.
    const listed = parseKalshiEvents(
      {
        events: [
          {
            ticker: "KXETH15M-1",
            series_ticker: "KXETH15M",
            title: "ETH Up or Down - 15 minutes",
            category: "Crypto",
            markets: [{ ticker_name: "KXETH15M-1-30", status: "active" }],
          },
          {
            ticker: "KXBTC15M-1",
            series_ticker: "KXBTC15M",
            title: "BTC Up or Down - 15 minutes",
            sub_title: "Nov 21 - 2:30PM EST to 2:45PM EST",
            category: "Crypto",
            markets: [
              {
                ticker_name: "KXBTC15M-1-30",
                yes_sub_title: "Target Price: $60,182.05",
                status: "active",
                yes_bid_dollars: "0.3600",
                volume_24h_contracts_fp: "1048610.00",
                close_date: "2026-11-21T19:45:00Z",
                open_date: "2026-11-21T19:30:00Z",
              },
            ],
          },
          { ticker: "KXBTC15M-2", series_ticker: "KXBTC15M", title: "BTC Up or Down - 15 minutes", markets: [{ ticker_name: "KXBTC15M-2-45", status: "active" }] },
          // Not listed: it has no markets.
          { ticker: "KXSOL15M-1", title: "SOL Up or Down - 15 minutes", markets: [] },
        ],
      },
      catalog,
    );
    expect(listed.map((event) => event.eventId)).toEqual(["KXETH15M-1", "KXBTC15M-1", "KXBTC15M-2"]);
    // The series take turns, in the order they were asked for.
    const named = matchSeries("15", catalog, 8);
    expect(bySeries(listed, named, 6).map((event) => event.eventId)).toEqual(["KXBTC15M-1", "KXETH15M-1", "KXBTC15M-2"]);
    const [btc, eth] = bySeries(listed, named, 1);
    expect(btc).toMatchObject({
      eventId: "KXBTC15M-1",
      subtitle: "Target Price: $60,182.05",
      leadId: "KXBTC15M-1-30",
      yesBid: 0.36,
      volume: 1048610,
      closeTime: "2026-11-21T19:45:00Z",
      openTime: "2026-11-21T19:30:00Z",
      tags: ["Nov 21 - 2:30PM EST to 2:45PM EST", "BTC 15 min", "Bitcoin"],
    });
    expect(eth.tags).toEqual(["ETH 15 min", "Ethereum"]);

    const house = polymarket(1, "CA-15 House Election Margin of Victory");
    const quarter = polymarket(2, "BTC Up or Down 15m");
    const ranked = rankSearch("15", { found: [doge], series: [btc, eth] }, { found: [house], series: [quarter] });
    expect(titles(ranked)).toEqual([
      "kalshi: BTC Up or Down - 15 minutes",
      "polymarketus: BTC Up or Down 15m",
      "kalshi: DOGE 15 min · $0.05 target",
      "polymarketus: CA-15 House Election Margin of Victory",
      "kalshi: ETH Up or Down - 15 minutes",
    ]);

    // On both lists, an event is listed once: the series' quotes, which are
    // of the moment, with the pictures and tags the venue's search sent.
    const picture = { src: "https://assets.kalshi.com/btc.webp", dark: null };
    const sent = { ...btc, yesBid: 0, images: [picture], tags: ["Trending"] };
    const once = rankSearch("btc 60,182", { found: [sent], series: [btc, eth] }, none);
    expect(once).toHaveLength(1);
    expect(once[0]).toMatchObject({ yesBid: 0.36, images: [picture] });
    expect(once[0].tags).toEqual([...btc.tags, "Trending"]);
    // A series' event that lacks the words is our guess, not the venue's, and goes.
    expect(rankSearch("lakers", { found: [doge], series: [btc] }, none)).toEqual([doge]);
  });

  it("picks the series a search names, the most traded first", () => {
    const series = [
      ...parseKalshiSeries({
        series: [
          { ticker: "KXDOGE15M", title: "DOGE 15 min", category: "Crypto", tags: ["Crypto", "DOGE", "15 min"], volume_fp: "538897387.00" },
          { ticker: "KXBTC15M", title: "BTC 15 min", category: "Crypto", tags: ["Crypto", "BTC", "15 min", "Bitcoin"], volume_fp: "37457497389.00" },
          { ticker: "KXBTCMAX150", title: "When will bitcoin hit 150k?", category: "Crypto", tags: ["BTC"], volume_fp: "37000000.00" },
          { ticker: "KXHIGHNY", title: "Highest temperature in NYC", category: "Climate and Weather", volume_fp: "157000000.00" },
          { ticker: "KXMVESPORTS", title: "Combo", category: "Sports" },
          { title: "No ticker" },
        ],
      }),
    ];
    const ids = (q: string, limit = 8) => matchSeries(q, series, limit).map((item) => item.id);
    expect(series).toHaveLength(4);
    expect(series[1]).toMatchObject({ categoryKey: "crypto", tags: ["BTC 15 min", "Crypto", "BTC", "15 min", "Bitcoin"] });
    // "150" only starts with "15", so it comes after the series that say "15".
    expect(ids("15")).toEqual(["KXBTC15M", "KXDOGE15M", "KXBTCMAX150"]);
    expect(ids("15", 1)).toEqual(["KXBTC15M"]);
    expect(ids("btc15min")).toEqual(["KXBTC15M"]);
    expect(ids("bitcoin")).toEqual(["KXBTC15M", "KXBTCMAX150"]);
    expect(ids("KXHIGHNY")).toEqual(["KXHIGHNY"]);
    expect(ids("weather nyc")).toEqual(["KXHIGHNY"]);
    expect(ids("lakers")).toEqual([]);
    expect(ids("")).toEqual([]);

    const theirs = parsePolymarketSeries({
      series: [
        { id: "590", slug: "eth-updown-15m", title: "ETH Up or Down (15m)" },
        { id: 375, slug: "btc-updown-15m", title: "Bitcoin Up or Down (15m)" },
        { id: "13", slug: "oscars-2026", title: "Oscars 2026" },
        { slug: "no-id", title: "No id" },
      ],
    });
    expect(theirs).toHaveLength(3);
    expect(theirs[1]).toMatchObject({ id: "375", slug: "btc-updown-15m" });
    // Polymarket US publishes no volume, so the longest-standing series leads.
    expect(matchSeries("15", theirs, 8).map((item) => item.id)).toEqual(["375", "590"]);
    expect(matchSeries("btc", theirs, 8).map((item) => item.title)).toEqual(["Bitcoin Up or Down (15m)"]);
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
      sort: "relevance",
      page: 1,
      view: "grid",
    });
    expect(parseBoardQuery({ sort: "closing", page: "99", view: "list" })).toMatchObject({
      sort: "closing",
      page: 5,
      view: "list",
    });
    expect(parseBoardQuery({ q: "x".repeat(200) }).q).toHaveLength(80);
    expect(isEventId("polymarketus", "122355")).toBe(true);
    expect(isEventId("polymarketus", "fed-decision")).toBe(false);
    expect(isEventId("kalshi", "KXHIGHNY-26OCT28")).toBe(true);
    expect(isEventId("kalshi", "../etc")).toBe(false);
    expect(marketPath("kalshi", "KXHIGHNY-26OCT28")).toBe("/markets/kalshi/KXHIGHNY-26OCT28");
    expect(categoryKey("Climate and Weather")).toBe("climate");
    expect(interleave(["a"], ["b", "c"])).toEqual(["a", "b", "c"]);
    expect(interleave(["a", "d"], [], ["b"], ["c", "e", "f"])).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(interleave()).toEqual([]);
  });

  it("orders a search by best match, unless another order was chosen", () => {
    expect(parseBoardQuery({ q: "fed" }).sort).toBe("relevance");
    expect(parseBoardQuery({ q: "fed", sort: "volume" }).sort).toBe("volume");
    // There is no best match without a search.
    expect(parseBoardQuery({ sort: "relevance" }).sort).toBe("volume");

    const board = parseBoardQuery({});
    expect(boardHref(board, { q: "fed" })).toBe("/markets?q=fed");
    expect(boardQueryOf(boardHref(board, { q: "fed" })).sort).toBe("relevance");

    const searching = parseBoardQuery({ q: "fed", page: "2", view: "list" });
    expect(boardHref(searching, { q: "fed rate" })).toBe("/markets?q=fed+rate&view=list");
    expect(boardHref(searching, { q: "" })).toBe("/markets?view=list");
    expect(boardQueryOf(boardHref(searching, { q: "" })).sort).toBe("volume");
    expect(boardHref(searching, { sort: "volume" })).toBe("/markets?q=fed&sort=volume&view=list");
    expect(boardHref(searching, { page: 3 }, "/api/markets")).toBe("/api/markets?q=fed&page=3&view=list");

    // A chosen order outlasts the search it was chosen in, and the next one.
    const closing = parseBoardQuery({ q: "fed", sort: "closing" });
    expect(boardHref(closing, { q: "lakers" })).toBe("/markets?q=lakers&sort=closing");
    expect(boardHref(closing, { q: "" })).toBe("/markets?sort=closing");
    const byVolume = parseBoardQuery({ q: "fed", sort: "volume" });
    expect(boardHref(byVolume, { category: "economics" })).toBe("/markets?q=fed&category=economics&sort=volume");
    expect(boardHref(byVolume, { q: "" })).toBe("/markets");
  });

  it("reads the filters back out of a board's address", () => {
    const query = parseBoardQuery({ q: "nyc weather", venue: "kalshi", category: "climate", page: "2", view: "list" });
    expect(boardQueryOf(boardHref(query, { page: 2 }))).toEqual(query);
    expect(boardQueryOf("/markets")).toEqual(parseBoardQuery({}));
  });
});

describe("resolved markets", () => {
  it("leads a settled Kalshi game with its winner, and says when it paid", () => {
    const event = parseKalshiEvent({
      event: {
        event_ticker: "KXNFLGAME-26NOV08DENCAR",
        title: "Denver vs Carolina",
        category: "Sports",
        markets: [
          {
            ticker: "KXNFLGAME-26NOV08DENCAR-CAR",
            yes_sub_title: "Carolina",
            status: "finalized",
            result: "no",
            last_price_dollars: "0.0100",
            settlement_ts: "2026-11-08T21:15:32.339575Z",
          },
          {
            ticker: "KXNFLGAME-26NOV08DENCAR-DEN",
            yes_sub_title: "Denver",
            status: "finalized",
            result: "yes",
            last_price_dollars: "0.9900",
            settlement_ts: "2026-11-08T21:15:32.339575Z",
          },
        ],
      },
    })!;
    expect(event.open).toBe(false);
    // Not Carolina, which a 1¢ price would otherwise put first.
    expect(event.leadId).toBe("KXNFLGAME-26NOV08DENCAR-DEN");
    const denver = event.contracts.find((contract) => contract.id === event.leadId)!;
    expect(denver).toMatchObject({ settlement: 1, settledAt: "2026-11-08T21:15:32.339575Z", sideNames: null });
    expect(resolutionOf(denver)).toEqual({ side: "yes", name: "Yes", payout: 1 });
  });

  it("reads a Kalshi scalar market's settlement price", () => {
    const event = parseKalshiEvent({
      event: {
        event_ticker: "KXCPI-26OCT",
        title: "CPI in October",
        markets: [{ ticker: "KXCPI-26OCT-T3", yes_sub_title: "Above 3%", status: "finalized", result: "", settlement_value_dollars: "0.4500" }],
      },
    })!;
    expect(event.contracts[0].settlement).toBe(0.45);
    expect(resolutionOf(event.contracts[0])).toEqual({ side: null, name: null, payout: 0.45 });
  });

  it("names the side that won a Polymarket game, and leads with the moneyline", () => {
    const side = (description: string, long: boolean, price: string) => ({ description, long, price });
    const event = parsePolymarketEvent({
      event: {
        id: 189202,
        title: "DEN Broncos vs. CAR Panthers",
        category: "sports",
        closed: true,
        markets: [
          {
            slug: "astatc-nfl-den-car-2026-11-08-fs-den",
            title: "Denver Broncos scores first",
            status: "MARKET_STATUS_RESOLVED",
            closed: true,
            marketSides: [side("Yes", true, "1"), side("No", false, "0")],
          },
          {
            slug: "aec-nfl-den-car-2026-11-08",
            title: "DEN Broncos vs CAR Panthers",
            marketType: "moneyline",
            sportsMarketTypeV2: "SPORTS_MARKET_TYPE_MONEYLINE",
            status: "MARKET_STATUS_RESOLVED",
            closed: true,
            marketSides: [side("Broncos", true, "1"), side("Panthers", false, "0")],
          },
          {
            slug: "asc-nfl-den-car-2026-11-08-1h-neg-10pt5",
            title: "DEN -10.5 1H",
            status: "MARKET_STATUS_RESOLVED",
            closed: true,
            marketSides: [side("-10.50", true, "0"), side("+10.50", false, "1")],
          },
        ],
      },
    })!;
    expect(event.leadId).toBe("aec-nfl-den-car-2026-11-08");
    const byId = new Map(event.contracts.map((contract) => [contract.id, contract]));
    expect(resolutionOf(byId.get("aec-nfl-den-car-2026-11-08")!)).toEqual({ side: "yes", name: "Broncos", payout: 1 });
    // The NO side won the spread: +10.5.
    expect(resolutionOf(byId.get("asc-nfl-den-car-2026-11-08-1h-neg-10pt5")!)).toEqual({ side: "no", name: "+10.50", payout: 0 });
    // A plain prop has no named sides.
    expect(byId.get("astatc-nfl-den-car-2026-11-08-fs-den")?.sideNames).toBeNull();
  });

  it("has no resolution before the venue settles", () => {
    expect(resolutionOf({ settlement: null, sideNames: null })).toBeNull();
  });
});
