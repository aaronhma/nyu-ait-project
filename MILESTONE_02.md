# Milestone 02

## Completed by [@aaronhma](https://github.com/aaronhma)

## Try it out: https://final-project-aaronhma.onrender.com/

> [!NOTE]
> I received approval from Professor Versoza to use Next.js and Supabase on Thursday, November 5, 2026.

> [!WARNING]
> The website has major bugs and UI glitches, so do not replace your current Kalshi/Polymarket.us setup with Polytrading yet. Also, all user data will be deleted in the next database update. The goal for Milestone 3 is to fully develop all features and fix most bugs and UI problems.

## Repository Link

https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma

## Special Instructions for Using Form (or Login details if auth is part of your project)

> [!CAUTION]
> You must create an account to test out the form feature.

Polytrading uses passwordless email sign-in (Supabase magic links):

1. Go to the `/login` page, enter any email address you can check, and click the sign-in link that gets emailed to you, generally within 60 seconds. You can request another link if you don't receive one. A new email address creates an account automatically.

**Important:** Only 2 emails can be sent per hour due to free plan limitations, so if you receive a rate limit exceeded error, you will need to wait a bit.

2. Once you're signed in, go to the `/watchlists` page and use the **New watchlist** form to create a watchlist. The name you type becomes the URL (for example, "Basketball tonight" becomes `/watchlists/basketball-tonight`). ***(This will change in a future update due to slug uniqueness issues.)***
3. **Modify**: click the watchlist's title to rename it. The URL slug changes to match. Open any market from `/markets` and use the watch menu to add it to a watchlist, then add or edit a note on that row.
4. **Delete**: click **Delete** next to the watchlist title and confirm, or remove a single market from the watchlist's table.

The market pages (`/markets`, `/markets/:platform/:eventId`) also has forms for trading event contracts. You can interact with them while signed out, but placing trades requires you to sign in.

## URL for form 

After signing in:

https://final-project-aaronhma.onrender.com/watchlists

## URL for form result

You will need to create a new watchlist with a name, and a `<slug>` will automatically created, with the URL at `https://final-project-aaronhma.onrender.com/watchlists/<slug>`. After you submit the form you're redirected to the new watchlist's page, and it also shows up in the list of all watchlists on the left.

The watchlist is also served by an API endpoint that returns JSON reflecting every change: `GET https://final-project-aaronhma.onrender.com/api/watchlists/<id>`. Items are changed with `POST /api/watchlists/<id>/items`, `PATCH /api/watchlists/<id>/items/<marketId>` (note) and `DELETE /api/watchlists/<id>/items/<marketId>`.

## URL to github that shows line of code where research topic(s) are used / implemented

- **Kalshi Trade API** (external API): the API base URLs, and the event/market requests
  - https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/lib/markets/load.ts#L15-L19
  - https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/lib/markets/load.ts#L99-L120
  - https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/lib/markets/load.ts#L137-L145
- **Polymarket US API** (external API): the event search and event list requests
  - https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/lib/markets/load.ts#L122-L135
- **TradingView Lightweight Charts** (client-side library): the live YES-price chart on each market page (progress started on this, but not complete)
  - https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/components/price-chart.tsx#L118-L135
- **Next.js + TypeScript**: Server Actions that handle the watchlist form (create / rename / delete)
  - https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/app/watchlists/actions.ts#L11-L31
- **tailwind.css**: the styles for the watchlist form
  - https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/components/watchlist-forms.tsx#L7-L14

You can also see these on the deployed site: `/markets` lists live markets from both Kalshi and Polymarket US, and each market page shows the Lightweight Charts price chart.

## References 

- [Kalshi API documentation](https://docs.kalshi.com/welcome): the requests in [lib/markets/load.ts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/lib/markets/load.ts#L99-L145) follow its event and market endpoints
- [Polymarket US API documentation](https://docs.polymarket.us/api-reference/introduction): the [events and search requests](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/lib/markets/load.ts#L122-L135)
- [TradingView Lightweight Charts docs](https://tradingview.github.io/lightweight-charts/): the [`createChart` setup](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/components/price-chart.tsx#L118-L135)
- [Next.js Server Actions and `useActionState`](https://nextjs.org/docs/app/guides/server-actions): the [watchlist forms](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/components/watchlist-forms.tsx#L16-L19)
- [Supabase JavaScript client](https://supabase.com/docs/reference/javascript/introduction): the insert / update / delete queries in [lib/watchlists/store.ts](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/85eb1cd9a23ce6cc6b98d738db1eea9d7752ee01/lib/watchlists/store.ts#L172-L272)
- Polymarket.us for design
- Kalshi.com for design
- https://reactbits.dev/ for the hero background in [components/gradient-ascii.tsx](https://github.com/nyu-csci-ua-0467-001-002-fall-2026/final-project-aaronhma/blob/main/components/gradient-ascii.tsx)
