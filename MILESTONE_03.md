# Milestone 03

## Completed by [@aaronhma](https://github.com/aaronhma)

## Try it out: https://final-project-aaronhma.onrender.com/

> [!NOTE]
> I received approval from Professor Versoza to use Next.js and Supabase on Thursday, November 5, 2026.

## Repository Link

https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma

## URL for form 1 (from previous milestone) 

After signing in:

https://final-project-aaronhma.onrender.com/watchlists

You will need to create a new watchlist with a name, and a `<slug>` will automatically created, with the URL at `https://final-project-aaronhma.onrender.com/watchlists/<slug>`. After you submit the form you're redirected to the new watchlist's page, and it also shows up in the list of all watchlists on the left.

The watchlist is also served by an API endpoint that returns JSON reflecting every change: `GET https://final-project-aaronhma.onrender.com/api/watchlists/<id>`. Items are changed with `POST /api/watchlists/<id>/items`, `PATCH /api/watchlists/<id>/items/<marketId>` (note) and `DELETE /api/watchlists/<id>/items/<marketId>`.

## Special Instructions for Form 1

> [!CAUTION]
> You must create an account to test out the form feature.

Polytrading uses passwordless email sign-in (Supabase magic links):

1. Go to the `/login` page, enter any email address you can check, and click the sign-in link that gets emailed to you, generally within 60 seconds. You can request another link if you don't receive one. A new email address creates an account automatically.

**Important:** Only 2 emails can be sent per hour due to free plan limitations, so if you receive a rate limit exceeded error, you will need to wait a bit.

2. Once you're signed in, go to the `/watchlists` page and use the **New watchlist** form to create a watchlist. The name you type becomes the URL (for example, "Basketball tonight" becomes `/watchlists/basketball-tonight`). ***(This will change in a future update due to slug uniqueness issues.)***
3. **Modify**: click the watchlist's title to rename it. The URL slug changes to match. Open any market from `/markets` and use the watch menu to add it to a watchlist, then add or edit a note on that row.
4. **Delete**: click **Delete** next to the watchlist title and confirm, or remove a single market from the watchlist's table.

The market pages (`/markets`, `/markets/:platform/:eventId`) also has forms for trading event contracts. You can interact with them while signed out, but placing trades requires you to sign in.

## URL for form 2 (for current milestone)

After signing in:

https://final-project-aaronhma.onrender.com/alerts

The result shows on the same page. After you submit the **New alert** form, the alert appears in the **Your alerts** table right below it, with its target, the live YES price, and its status. It also shows up under the bell in the nav bar and in the alerts panel on `/dashboard`.

The alerts are also served by an API endpoint that returns JSON reflecting every change (while signed in): `GET https://final-project-aaronhma.onrender.com/api/alerts`. The form submits to `POST /api/alerts`, and canceling an alert uses `DELETE /api/alerts/<id>`.

## Special Instructions for Form 2

> [!CAUTION]
> You must be signed in to test this form. Sign in the same way as for Form 1.

1. Go to the `/alerts` page (**Alerts** in the nav bar).
2. **Market**: type at least 2 characters (for example, `nba` or `fed`) to search both Kalshi and Polymarket US exchanges, then click one of the outcomes listed under an event. The field then shows that outcome's current YES price (for example, "now 42¢").
3. **Condition**: choose **YES price rises above** or **YES price falls below**.
4. **Price**: enter a number between 0 and 100, in cents (`65` means 65¢). The level has to be one the price hasn't reached yet. For example, if YES is at 42¢, "rises above" needs a number higher than 42. Otherwise the form shows an error like "YES is already at 42¢."
5. Entering a **Note** is optional (up to 280 characters).
6. Click **Create alert**. You'll see "Alert set: ..." under the form, and the new alert shows up in **Your alerts** with the status **Active**.
7. **Delete**: click **Cancel** on an active alert, or **Clear** on one that already triggered or expired.

To see an alert trigger, set a level 1¢ away from the current price on a busy market (a game that is live works best). Alerts are checked about every 10 seconds while Polytrading is open in a tab. There is no background job yet, so nothing triggers while the site is closed. When the price crosses your level, an "Alert triggered" notification pops up on whatever page you're on, the bell in the nav bar shows a count, and the alert's status changes to **Triggered**.

The form also enforces a few rules: at most 25 active alerts, no duplicate alerts (same market, condition, and price), and no alerts on closed markets.

## URL(s) to github repository with commits that show progress on research

Prior to Milestone 3, Milestone 2 accomplished the completion of the following research topics:

- [X] (3 points) TypeScript
- [X] (6 points) Next.js
- [X] (2 points) tailwind.css
- [X] (3 points) Kalshi Trade API (external API)
- [X] (3 points) Polymarket US API (external API)
- [ ] (3 points) socket.io for live market data **⬅️ TBD in Milestone 3**
- [ ] (2 points) TradingView Lightweight Charts (client-side library) **⬅️ Completed in Milestone 3**

Commits in Milestone 3 that show progress on each topic:

- **TradingView Lightweight Charts** (client-side library)
  - [f1da9fc: Tradingview candle charts, improved price charts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/commit/f1da9fc1c019ae749b21680a813f97d8e8924626) adds a candlestick + volume chart ([components/candle-chart.tsx](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/144e288257ceffcd8101e7d3a8888a8665688cf1/components/candle-chart.tsx#L84-L130)) next to the line chart from Milestone 2, with a **Candles / Lines** toggle on each market page
- **Kalshi Trade API** (external API)
  - [bc0bb57: Live scores](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/commit/bc0bb5712133033cb7b645adbf0fac40417d377c) requests live game data from `/live_data/milestone/<id>`, `/milestones/<id>` and `/structured_targets` ([lib/markets/live.ts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/144e288257ceffcd8101e7d3a8888a8665688cf1/lib/markets/live.ts#L94-L125))
  - [f1da9fc: Tradingview candle charts, improved price charts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/commit/f1da9fc1c019ae749b21680a813f97d8e8924626) requests candlesticks from `/series/<series>/markets/<ticker>/candlesticks` ([lib/markets/depth.ts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/144e288257ceffcd8101e7d3a8888a8665688cf1/lib/markets/depth.ts#L105))
  - [852dc9b: Resolved outcomes UI, fixed tennis scores](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/commit/852dc9b28504616e60430b874173711c6ce92790) reads each market's settlement result, so resolved markets show the outcome that won
- **Polymarket US API** (external API)
  - [bc0bb57: Live scores](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/commit/bc0bb5712133033cb7b645adbf0fac40417d377c) requests each event's live game feed from `/v1/events/<id>/<feed>` ([lib/markets/live.ts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/144e288257ceffcd8101e7d3a8888a8665688cf1/lib/markets/live.ts#L202))
- **Next.js + TypeScript**
  - [4ce0355: Dashboard & alerts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/commit/4ce0355b411f2cb443f655f1620bb8c29b23a9ee) adds the Route Handlers behind the alerts form ([app/api/alerts/route.ts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/144e288257ceffcd8101e7d3a8888a8665688cf1/app/api/alerts/route.ts#L11-L23)), a Server Action for the dashboard, and a typed alert model with unit tests ([lib/alerts/model.ts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/144e288257ceffcd8101e7d3a8888a8665688cf1/lib/alerts/model.ts#L85-L105))
  - [94daf56: Faster page loading](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/commit/94daf56d13b89eb0db23de39bc975362325b32fd) adds a `loading.tsx` skeleton for each route and loads each page's data in parallel
- **tailwind.css**
  - [2e30fdd: Alerts menu, custom menu UI, bug fixes](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/commit/2e30fdd592f3c4840a2796f653ce91df443cf5d4) styles the alerts bell menu and a custom select ([components/select.tsx](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/144e288257ceffcd8101e7d3a8888a8665688cf1/components/select.tsx))
  - [144e288: Marketing page + footer](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/commit/144e288257ceffcd8101e7d3a8888a8665688cf1) styles the new landing page and footer

You can also see these on the deployed site: `/markets` lists live markets from both Kalshi and Polymarket US, each market page has the Lightweight Charts price chart with the **Candles / Lines** toggle, and markets for live games show the score.

## References 

- [Kalshi API documentation](https://docs.kalshi.com/welcome): the requests in [lib/markets/load.ts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/lib/markets/load.ts#L99-L145) follow its event and market endpoints
- [Polymarket US API documentation](https://docs.polymarket.us/api-reference/introduction): the [events and search requests](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/lib/markets/load.ts#L122-L135)
- [TradingView Lightweight Charts docs](https://tradingview.github.io/lightweight-charts/): the [`createChart` setup](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/components/price-chart.tsx#L118-L135)
- [Next.js Server Actions and `useActionState`](https://nextjs.org/docs/app/guides/server-actions): the [watchlist forms](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/components/watchlist-forms.tsx#L16-L19)
- [Supabase JavaScript client](https://supabase.com/docs/reference/javascript/introduction): the insert / update / delete queries in [lib/watchlists/store.ts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/lib/watchlists/store.ts#L172-L272)
- Polymarket.us for design
- Kalshi.com for design
- [https://www.diabrowser.com/](https://www.diabrowser.com/) for design in [components/footer-rays.tsx](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/main/components/footer-rays.tsx)
- https://reactbits.dev/ for the hero background in [components/gradient-ascii.tsx](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/main/components/gradient-ascii.tsx)
