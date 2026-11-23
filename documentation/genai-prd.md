# Product Requirements Document: Database and Paper Trading Ledger

## 1. Feature description

The Supabase (Postgres) database layer for Polytrading, generated with Claude Code: every table, its checks, the privacy rules, and the database functions that move paper money.

Polytrading needs to store each user's data (paper account, watchlists, alerts, orders and trade journal) and keep it private, while sharing one copy of each market between everyone. Paper trading also needs to move fake money safely. A trade has to check the cash or contracts the user has, record the order and its fill, and update the balance and position together, so that no bug or double click can create money out of nothing.

Users never write money, orders or positions directly. The server places paper trades through database functions that only the server's secret key can call.

## 2. Functional requirements

Prices are stored the way both exchanges quote them: as a number from 0 to 1, where `0.56` means 56¢ or a 56% chance.

**Signing up**

- **FR-1:** When someone signs in for the first time, a new row appears in Supabase's `auth.users` table. The database then creates their profile and a **Paper** account with $10,000 of cash, and makes it their default account. The username comes from the part of the email before the `@`. If that name is taken, a short suffix is added. ([init.sql L317–358](../supabase/migrations/20261105120000_init.sql#L317-L358))
- **FR-2:** Deleting a user deletes their profile, accounts, watchlists, orders, fills, positions, payouts and alerts.

**Privacy**

- **FR-3:** A signed-in user can read and change only their own rows. A query for another user's watchlists, alerts, orders or accounts returns nothing, as if those rows did not exist. ([init.sql L369–512](../supabase/migrations/20261105120000_init.sql#L369-L512))
- **FR-4:** Markets are shared. Anyone, signed in or not, can read them, but no user can write them. The server saves a market, using the secret key, whenever someone trades it, watches it or sets an alert on it.
- **FR-5:** An order can only use an account that belongs to the same user, and a user's default account must be their own. ([init.sql L109–131](../supabase/migrations/20261105120000_init.sql#L109-L131), [L253–273](../supabase/migrations/20261105120000_init.sql#L253-L273))

**Watchlists (Form 1)**

- **FR-6:** A user can have many watchlists. A name is 1–60 characters, and its URL slug is unique per user, so two users can both have `/watchlists/nba`. A market can be on a watchlist once, with an optional note of up to 280 characters. Deleting a watchlist deletes its items.

**Orders and the trade journal (Form 2)**

- **FR-7:** A user can read their orders, fills, positions and payouts, but cannot insert, change or delete them. The one exception is the order's **thesis**, the journal note of up to 1,000 characters, which they can edit. ([paper_trading.sql L13–16](../supabase/migrations/20261107120000_paper_trading.sql#L13-L16))
- **FR-8:** When the server places a **buy**, the database checks the account's cash minus the cash already promised to resting buy orders. If that is less than the cost plus the fee, the order is rejected with `insufficient_cash`. When the server places a **sell**, the database checks the contracts held minus those already promised to resting sell orders. If the sell is bigger, it is rejected with `insufficient_position`. ([L132–201](../supabase/migrations/20261107120000_paper_trading.sql#L132-L201))
- **FR-9:** An order that fills right away fills in full. It records the fill, takes cost plus fee from cash for a buy or adds proceeds minus fee for a sell, and updates the position with a weighted average price. A position that reaches 0 contracts is removed. ([L99–130](../supabase/migrations/20261107120000_paper_trading.sql#L99-L130))
- **FR-10:** A limit order that can't fill yet **rests**. When the server later sees the market reach its price, the database checks the cash or contracts again and fills it. If they are gone, it cancels the order and gives a reason, for example "Not enough cash when the price was reached." ([L203–244](../supabase/migrations/20261107120000_paper_trading.sql#L203-L244))
- **FR-11:** Closing a position first cancels the resting sell orders on it, then sells all of it.
- **FR-12:** If the same order is submitted twice (the same `client_order_id`), only one order is saved.
- **FR-13:** When a market settles, every paper position in it is paid out. YES is paid the settlement price, usually $1 or $0, and NO is paid the rest. Each payout is recorded in `paper_settlements` for the trade journal. Positions in that market are removed, resting orders in it are canceled, and the market is marked settled. ([L246–285](../supabase/migrations/20261107120000_paper_trading.sql#L246-L285))
- **FR-14:** Two trades on the same account never run at the same time. Every function that moves money locks the account row first, so the checks in FR-8 and FR-10 can't race.

**Accounts page**

- **FR-15:** **Reset to $10,000** puts a user's paper account back to $10,000 of cash. It deletes its orders (and their fills and thesis notes), positions and payouts, as if the account had just been opened. A user can only reset their own paper account. ([paper_reset.sql](../supabase/migrations/20261108120000_paper_reset.sql))

**Alerts (Form 3)**

- **FR-16:** An alert stores its market, a condition (`above` or `below`), a price from 0 to 1, an optional note of up to 280 characters, a status (`active`, `triggered` or `canceled`), and the time and price it triggered at.

## 3. What changes and what stays untouched

**Changes:**

- The `supabase/migrations/` folder:
  - [20261105120000_init.sql](../supabase/migrations/20261105120000_init.sql): tables, types, checks, the sign-up trigger and row level security
  - [20261107120000_paper_trading.sql](../supabase/migrations/20261107120000_paper_trading.sql): the paper trading functions and payouts
  - [20261108120000_paper_reset.sql](../supabase/migrations/20261108120000_paper_reset.sql): resetting a paper account to $10,000
- The Supabase project: the tables, types, triggers, policies and functions those files create.

**Left untouched:**

- Supabase Auth itself (the `auth.users` table and the magic-link emails). The schema only adds a trigger that runs after a new user is created.
- Market data. Events, prices, order books, charts and live scores are read live from Kalshi and Polymarket US and are never stored, except the one row per market that orders, watchlists and alerts point to.
- The socket.io live feeds, which keep everything in memory.
- The odds format preference (cents or percent), which is kept in a cookie.
- All pages, components and styles.

## 4. Security and privacy concerns

| Concern | How the database handles it |
|---|---|
| One user seeing or changing another user's data | Row level security is on for every table, and every policy compares the row's owner with `auth.uid()`. Signed-out visitors can read only markets. |
| A user giving themselves money, or editing a trade after it happened | Signed-in users have no insert, update or delete rights on accounts, orders, fills or positions, only on an order's `thesis`. Money moves only inside `security definer` functions that only the `service_role` (secret key) can run. |
| The server trading from the wrong user's account | The server passes the signed-in user's id, and each function checks that the account belongs to that user and is a paper account. Otherwise it raises `paper_account_unavailable`. |
| Two requests spending the same cash (race condition) | Each function locks the account row (`for update`) before checking cash or contracts. All functions lock in the same order (account, then order), so they can't deadlock. |
| Double-clicking **Place paper order** | `client_order_id` is unique, so a second copy of the same order is refused. |
| Leaking the secret key | `SUPABASE_SECRET_KEY` is only read on the server (`lib/supabase/admin.ts` imports `server-only`) and never has the `NEXT_PUBLIC_` prefix, so it is never sent to the browser. |
| Hijacking a `security definer` function | Each one sets `search_path = public`, so a user can't swap in their own tables or functions. |
| Passwords | None are stored. Polytrading signs in with magic links handled by Supabase Auth. |
| Exchange API keys | The `account_credentials` table is always empty, so no API keys are stored. |
| Bad data | Every price must be between 0 and 1. Names, notes and theses have length limits, and an order's shape is checked (a limit order needs a price, a market order can't have one). |

## 5. Acceptance criteria

**Automated tests.** `bun run test` must pass. The unit tests cover the code that decides what gets sent to the database functions:

- fill prices, price steps and venue fees in [lib/trading/pricing.test.ts](../lib/trading/pricing.test.ts)
- realized profit from replaying trades and payouts in [lib/trading/ledger.test.ts](../lib/trading/ledger.test.ts)
- watchlist slugs in [lib/watchlists/slug.test.ts](../lib/watchlists/slug.test.ts)
- alert rules in [lib/alerts/model.test.ts](../lib/alerts/model.test.ts)

The SQL itself has no automated tests, so it is checked with the manual steps below.

**Manual testing on the site:**

1. Sign in with a new email address. `/accounts` shows a **Paper** account with $10,000. (FR-1)
2. Buy 10 YES at the market. Cash goes down by the cost plus the fee, and the position appears on `/portfolio`. (FR-8, FR-9)
3. Try to buy more than the cash allows. The ticket says "That costs more than your $… available." and the cash does not change. (FR-8)
4. Try to sell more contracts than you hold. The ticket says "You hold … in this outcome." and nothing is sold. (FR-8)
5. Place a limit buy below the current price. It shows under **Open orders**, and the cash it needs is held from your buying power. Click **Cancel** and the buying power comes back. (FR-10)
6. Edit an order's thesis on `/portfolio` and reload. The new thesis is still there. (FR-7)
7. Click **Close** on a position. All of it is sold, and any resting sells on it are canceled. (FR-11)
8. Click **Reset to $10,000** on `/accounts`. Cash is $10,000, and positions, open orders and activity are empty. (FR-15)
9. In a second browser, sign in as a different user. That user can't open the first user's watchlist URL, and `GET /api/watchlists/<first user's watchlist id>` does not return it. (FR-3)

**Manual testing in the Supabase SQL editor.** These queries only read, so they are safe to run on the live project.

```sql
-- Signed-in users can't write money, orders or positions (FR-7). Expect false, false, true.
select has_table_privilege('authenticated', 'public.accounts', 'update'),
       has_table_privilege('authenticated', 'public.orders', 'insert'),
       has_column_privilege('authenticated', 'public.orders', 'thesis', 'update');

-- Only the secret key can run the money functions. Expect false.
select has_function_privilege('authenticated',
  'public.paper_reset_account(uuid, uuid)', 'execute');

-- Row level security is on for every table (FR-3). Expect true on every row.
select relname, relrowsecurity
from pg_class
where relnamespace = 'public'::regnamespace and relkind = 'r'
order by relname;

-- Every new user got a $10,000 paper account as their default (FR-1).
select p.username, a.kind, a.starting_cash, p.default_account_id = a.id as is_default
from public.profiles p
join public.accounts a on a.user_id = p.id
order by p.created_at desc
limit 5;
```

This one acts as a user who owns nothing. It should see 0 watchlists even though other users have some (FR-3):

```sql
begin;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-000000000000", "role": "authenticated"}', true);
select count(*) from public.watchlists;  -- expect 0
rollback;
```
