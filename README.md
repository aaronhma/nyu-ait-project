# Polytrading

## Completed by [@aaronhma](https://github.com/aaronhma)

- **ATTENTION GRADERS!** View Milestone 2 progress report at MILESTONE_02.md [here](MILESTONE_02.md).

> [!NOTE]
> I received approval from Professor Versoza to use Next.js and Supabase on Thursday, November 5, 2026.

> [!WARNING]
> The website has major bugs and UI glitches, so do not replace your current Kalshi/Polymarket.us setup with Polytrading yet. Also, all user data will be deleted in the next database update. The goal for Milestone 3 is to fully develop all features and fix most bugs and UI problems.

## Overview

Prediction markets like [Kalshi](https://kalshi.com/) and [Polymarket](https://polymarket.us/) (founded by an NYU dropout!) show real-time polls of real-world events, backed by real traders with capital. Prediction markets help analysts and key stakeholders in today's world have additional insights in their decision making with participants with skin in the game.

But for traders looking to make profit on these platforms, jumping back and forth between two different platforms with jarring UI differences make trading difficult. The goal of Polytrading is to bring advancing trading tools for everyone.

Key features that will level up your trading:

- **Advanced charting**: Institutional-level price charts
- **Live order book & advanced charting**: Advanced live order book data with recent trades
- **Clean Live Chat**: Hide GIFs, emojis, and traders with no skin in the game from appearing in the live chat
- **Side-by-side comparisons**: Compare substantially similar event contracts on both platforms side-by-side, helping you find arbitrage opportunities quicker and automatically (coming soon!)
- **Watchlists**: Create watchlists to save events you want to keep an eye on, but don't want to trade just yet
- **Price alerts**: Get notified when the price of an event contract hits your target
- **Trade on one platform**: One platform to make trades on Kalshi and Polymarket instantly with market and limit order support
- **Paper trading**: Trade with fake capital to build your skills

_**Disclosure**_: Polytrading is not affiliated with Kalshi or Polymarket, and is not an exchange or regulated by the CFTC. This project is simply using their API, you will need to create an account and get an API key from the prediction markets.

## Data Model

The application will store Users, Accounts, Markets, Watchlists, Orders and Alerts.

- each user can have many accounts connected, watchlists, orders and alerts. Each of those documents stores its owner's `user` id, so nobody can load another user's data
- an account is either the user's **paper** trading account or a linked **Kalshi** / **Polymarket US** account (an API key, encrypted before it's stored)
- a market is Polytrading's copy of one Kalshi or Polymarket US market, normalized into one shape. Markets are shared by all users and referenced by watchlist items, orders, alerts and paper positions
- a watchlist has many items (by embedding) and each item references a market
- an order references its user, the account it was sent to and its market, and embeds its fills
- an alert references its user and a market

```mermaid
erDiagram
    USER ||--o{ ACCOUNT : owns
    USER ||--o{ WATCHLIST : owns
    USER ||--o{ ORDER : places
    USER ||--o{ ALERT : sets
    ACCOUNT ||--o{ ORDER : receives
    ORDER }o--|| MARKET : "is for"
    ALERT }o--|| MARKET : watches
    WATCHLIST }o--o{ MARKET : "lists (embedded items)"
    ACCOUNT }o--o{ MARKET : "holds (paper positions)"
```

An example **User**:

```javascript
{
  _id: ObjectId("6720f1a2c3d4e5f6a7b8c901"),
  username: "aaron",
  hash: "c4e1…",  // pbkdf2 password hash
  salt: "8b2f…",
  preferences: {
    priceFormat: "cents",                                // show 56¢ (or "percent" for 56%)
    defaultAccount: ObjectId("6720f1a2c3d4e5f6a7b8c902") // → the paper Account below
  },
  createdAt: ISODate("2026-10-27T14:02:11Z"),
  updatedAt: ISODate("2026-10-27T14:02:11Z")
}
```

An example paper **Account**:

```javascript
{
  _id: ObjectId("6720f1a2c3d4e5f6a7b8c902"),
  user: ObjectId("6720f1a2c3d4e5f6a7b8c901"), // → User "aaron"
  kind: "paper",
  label: "Paper",
  paper: {
    startingCash: 10000,
    cash: 9444.90,
    positions: [
      { market: ObjectId("6720f1a2c3d4e5f6a7b8ca02"), side: "yes", quantity: 500, averagePrice: 0.70 }, // → Fed decision market
      { market: ObjectId("6720f1a2c3d4e5f6a7b8ca03"), side: "no",  quantity: 300, averagePrice: 0.57 }, // → Lakers vs. Celtics market
      { market: ObjectId("6720f1a2c3d4e5f6a7b8ca04"), side: "yes", quantity: 100, averagePrice: 0.30 }  // → Bitcoin market
    ]
  },
  status: "active",
  createdAt: ISODate("2026-10-27T14:02:11Z"),
  updatedAt: ISODate("2026-10-27T15:02:31Z")
}
```

An example exchange **Account**:

```javascript
{
  _id: ObjectId("6720f1a2c3d4e5f6a7b8c903"),
  user: ObjectId("6720f1a2c3d4e5f6a7b8c901"), // → User "aaron"
  kind: "kalshi",
  label: "Kalshi demo",
  environment: "demo",                        // Kalshi's fake-money exchange
  credentials: {
    keyId: "3f9c2a7e-0b1d-4c55-9e1a-7d2b8c6f41d2",
    secret: "Lm9Hc2…:q8Zx1v…:MIIEvQ…",          // encrypted private key (iv:authTag:ciphertext)
    algorithm: "rsa-pss"                       // how Polytrading signs this account's requests
  },
  status: "active",
  lastSyncedAt: ISODate("2026-10-27T15:40:02Z")
}
```

An example **Market** from Kalshi:

```javascript
{
  _id: ObjectId("6720f1a2c3d4e5f6a7b8ca01"),
  venue: "kalshi",
  ticker: "KXHIGHNY-26OCT28-T60",            // Kalshi market ticker
  eventTicker: "KXHIGHNY-26OCT28",
  seriesTicker: "KXHIGHNY",
  title: "Highest temperature in NYC on Oct 28?",
  outcome: "60° or above",                   // what YES means
  category: "Weather",
  status: "open",
  closeTime: ISODate("2026-10-29T03:59:00Z"), // 11:59 PM ET
  priceRanges: [{ start: 0, end: 1, step: 0.01 }], // valid prices (Kalshi's price_ranges)
  quote: {
    yesBid: 0.55,
    yesAsk: 0.57,
    lastPrice: 0.56,
    volume24h: 182000,                       // contracts
    openInterest: 41920,
    updatedAt: ISODate("2026-10-27T15:41:07Z")
  }
}
```

The same shape for a **Market** from Polymarket US, where the ticker is the market's slug:

```javascript
{
  _id: ObjectId("6720f1a2c3d4e5f6a7b8ca03"),
  venue: "polymarket",
  ticker: "aec-nba-lal-bos-2026-11-06",      // Polymarket US market slug
  eventTicker: "nba-lal-bos-2026-11-06",
  seriesTicker: "nba-2026-27",
  title: "Lakers vs. Celtics (Nov 6)",
  outcome: "Lakers win",
  category: "Sports",
  status: "open",
  closeTime: ISODate("2026-11-07T04:30:00Z"),
  priceRanges: [{ start: 0, end: 1, step: 0.001 }], // from orderPriceMinTickSize
  quote: { yesBid: 0.41, yesAsk: 0.42, lastPrice: 0.42, volume24h: 1200000, openInterest: 2350000, updatedAt: ISODate("2026-10-27T15:41:02Z") }
}
```

An example **Watchlist**:

```javascript
{
  _id: ObjectId("6720f1a2c3d4e5f6a7b8cb01"),
  user: ObjectId("6720f1a2c3d4e5f6a7b8c901"), // → User "aaron"
  name: "Macro & weather",
  slug: "macro-weather",                      // /watchlists/macro-weather
  items: [
    { market: ObjectId("6720f1a2c3d4e5f6a7b8ca01"), note: "fading the forecast", addedAt: ISODate("2026-10-27T15:01:44Z") }, // → NYC high temp market
    { market: ObjectId("6720f1a2c3d4e5f6a7b8ca02"), addedAt: ISODate("2026-10-26T10:12:09Z") },                              // → Fed decision market
    { market: ObjectId("6720f1a2c3d4e5f6a7b8ca04"), note: "hedge for BTC spot", addedAt: ISODate("2026-10-26T10:13:30Z") }   // → Bitcoin market
  ],
  createdAt: ISODate("2026-10-26T10:11:52Z")
}
```

An example **Order**:

```javascript
{
  _id: ObjectId("6720f1a2c3d4e5f6a7b8cc01"),
  user: ObjectId("6720f1a2c3d4e5f6a7b8c901"),    // → User "aaron"
  account: ObjectId("6720f1a2c3d4e5f6a7b8c903"), // → Account "Kalshi demo"
  market: ObjectId("6720f1a2c3d4e5f6a7b8ca01"),  // → Market KXHIGHNY-26OCT28-T60
  venueOrderId: "e1f4a9c2-7b3d-4e8a-9c61-5d2f0b8a7e34",   // id Kalshi assigned
  clientOrderId: "b7d0c2e4-91a3-4f6e-8a55-2c9e7f1d3b60",  // id Polytrading generated, so a retry can't place it twice
  action: "buy",
  side: "yes",
  orderType: "limit",
  price: 0.56,
  quantity: 10,
  timeInForce: "gtc",                            // good till canceled
  status: "partially_filled",
  filledQuantity: 4,
  averageFillPrice: 0.56,
  fees: 0.07,
  fills: [
    { price: 0.56, quantity: 4, fee: 0.07, executedAt: ISODate("2026-10-27T15:02:31Z") }
  ],
  thesis: "NWS forecast high is 63°F; market is only at 56%",
  createdAt: ISODate("2026-10-27T15:02:10Z"),
  updatedAt: ISODate("2026-10-27T15:02:31Z")
}
```

An example **Alert**:

```javascript
{
  _id: ObjectId("6720f1a2c3d4e5f6a7b8cd01"),
  user: ObjectId("6720f1a2c3d4e5f6a7b8c901"),   // → User "aaron"
  market: ObjectId("6720f1a2c3d4e5f6a7b8ca01"), // → Market KXHIGHNY-26OCT28-T60
  condition: "above",
  price: 0.65,
  status: "active",                             // becomes "triggered" with triggeredAt / triggeredPrice
  note: "take profit?",
  createdAt: ISODate("2026-10-27T15:05:00Z")
}
```

## [Link to Commented First Draft Schema](db.js)

## Wireframes

/login and /register - pages for logging in and creating an account (every new account starts with a $10,000 paper account)

![login and register](documentation/polytrading-auth.png)

/dashboard - page showing balances for every account, a live watchlist, open orders, positions and alerts

![dashboard](documentation/polytrading-dashboard.png)

/markets - page for searching and filtering open markets from both exchanges in one list, with live prices

![markets](documentation/polytrading-markets.png)

/markets/:venue/:ticker - page for trading one market: price chart, live order book, recent trades and the order ticket

![market](documentation/polytrading-market.png)

/portfolio - page showing positions, open orders and the order history / trade journal across all accounts

![portfolio](documentation/polytrading-portfolio.png)

/watchlists/:slug - page showing one watchlist with live prices, next to the list of all watchlists and a form for creating one (/watchlists shows the same page with the first watchlist selected)

![watchlists](documentation/polytrading-watchlists.png)

/alerts - page for creating price alerts and managing existing ones

![alerts](documentation/polytrading-alerts.png)

/accounts - page showing the paper account and connected exchange accounts, with the form for connecting a new API key

![accounts](documentation/polytrading-accounts.png)

## Site map

![site map](documentation/polytrading-sitemap.png)

`/` redirects visitors to `/markets` and logged-in users to `/dashboard`. The market pages will be public, but placing an order and every page in the gray box requires users to log in. Every page has a nav bar, so each page in the gray box can also be reached from any other.

## User Stories or Use Cases

1. as a visitor, I want to search open markets from Kalshi and Polymarket US in one list so that I don't have to check two apps to find what I'm looking for
2. as a visitor, I want to open a market and see its live order book, recent trades and price chart so that I can judge the price and liquidity before trading
3. as a visitor, I want to register for an account so that I can save watchlists and alerts and start paper trading
4. as a user, I want to log in and log out so that my accounts, API keys and trade journal stay private
5. as a user, I want a paper account with at least $10,000 of simulated money so that I can practice trading without risking my hard earned money
6. as a user, I want to connect my Kalshi (either demo or real, either is ok) or Polymarket US API key so that I can trade my real account from Polytrading
7. as a user, I want to place limit and market orders on YES or NO from an order ticket that shows the cost, payout and fee before I submit, so that I know my risk before every trade
8. as a user, I want to see and cancel my resting orders so that I can react when a market moves
9. as a user, I want a portfolio page with the positions, balances and profit and loss of all my accounts so that I can see my total exposure in one place
10. as a user, I want to write a short thesis on each order and read it again later so that I can learn from my wins and losses
11. as a user, I want to create named watchlists and add markets from either exchange so that I can follow the markets I care about with live prices
12. as a user, I want to set an alert for when a market's YES or NO price rises above or falls below a level so that I don't have to watch the screen all day
13. as a user, I want to switch prices between cents and percentages so that the numbers match how I think about odds
14. as a user, I want to disconnect an exchange account so that Polytrading no longer stores my API key

## Research Topics

- (3 points) TypeScript
  - Imagine JavaScript but with more features, will greatly simplify development by adding types to JavaScript
  - Candidate modules / solutions: plain JavaScript
- (6 points) Next.js
  - Built-in components for React apps, will greatly simplify development by removing lower-level work
  - Candidate modules / solutions: React (with Vite)
- (2 points) tailwind.css
  - Amazing CSS framework with deep customization options, will greatly simplify development by removing a lot of CSS work
  - Candidate modules / solutions: shadcn, Material UI
- (3 points) Kalshi Trade API (external API)
  - I will be using the Kalshi API to get data and place orders on Kalshi.
  - Candidate modules / solutions: Node's built-in `fetch` plus `crypto.sign` for signing and `ws` for the WebSocket client; the official [`kalshi-typescript`](https://www.npmjs.com/package/kalshi-typescript) SDK (generated from Kalshi's OpenAPI spec, though Kalshi warns it can lag behind the API)
- (3 points) Polymarket US API (external API)
  - I will be using the Polymarket US API to get data and place orders on Polymarket US.
   Candidate modules / solutions: the official [`polymarket-us`](https://www.npmjs.com/package/polymarket-us) TypeScript SDK (handles signing), or `fetch` with Ed25519 signing from Node's `crypto`; `ws` for streaming
- (3 points) socket.io for live market data
  - I will use socket.io to keep a two-way connection open between the server and each browser
  * Candidate modules / solutions: socket.io, plain `ws`, Server-Sent Events (`EventSource`), hosted services like Pusher or Ably
- (2 points) TradingView Lightweight Charts (client-side library)
  - The market page needs a YES-price chart that keeps updating. Kalshi's candlesticks (`/series/{series_ticker}/markets/{ticker}/candlesticks`) and Polymarket US's price history (`/v1/price-history`) map directly onto its candlestick and line series, so this will make my development of the charting much easier
  - candidate modules / solutions: lightweight-charts, Chart.js, Apache ECharts, D3 (more flexible, much more work)

22 points total out of 10 required points

## [Link to Initial Main Project File](app.mjs)

## Annotations / References Used

1. [Kalshi API documentation](https://docs.kalshi.com/welcome): [API environments](https://docs.kalshi.com/getting_started/api_environments), [authenticated requests](https://docs.kalshi.com/getting_started/quick_start_authenticated_requests), [WebSockets](https://docs.kalshi.com/getting_started/quick_start_websockets), [order direction](https://docs.kalshi.com/getting_started/order_direction), [fixed-point prices and price ranges](https://docs.kalshi.com/getting_started/fixed_point_migration), [rate limits](https://docs.kalshi.com/getting_started/rate_limits)
2. [Polymarket US API documentation](https://docs.polymarket.us/api-reference/introduction): [authentication](https://docs.polymarket.us/api-reference/authentication), [events and markets](https://docs.polymarket.us/concepts/events-and-markets), [orders and the YES/NO model](https://docs.polymarket.us/concepts/orders), [markets WebSocket](https://docs.polymarket.us/api-reference/websocket/markets), [TypeScript SDK](https://docs.polymarket.us/api-reference/sdks/typescript/quickstart)
3. [Mongoose guide](https://mongoosejs.com/docs/guide.html) and [passport-local-mongoose](https://github.com/saintedlama/passport-local-mongoose) (the `passportLocalMongoose.default` import in [db.mjs](db.mjs) follows its ESM instructions)
4. [socket.io rooms](https://socket.io/docs/v4/rooms/) (the per-market rooms in [app.mjs](app.mjs))
5. [TradingView Lightweight Charts](https://tradingview.github.io/lightweight-charts/)
