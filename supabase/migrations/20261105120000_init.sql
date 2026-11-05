-- Polytrading schema. Replaces the old Mongoose models.
-- A price is an implied probability: 0.56 = 56¢ = 56%.
-- Kalshi sends "0.5600". Polymarket US sends { value: "0.56", currency: "USD" }.
-- Passwords live in auth.users. This file never stores a hash or salt.
-- Run this in the Supabase SQL editor, or with the Supabase CLI.

create extension if not exists pgcrypto;

-- 0.0000 through 1.0000. numeric(6,4) can hold it; the check keeps it on the grid's range.
create domain public.contract_price as numeric(6, 4)
  check (value >= 0 and value <= 1);

create type public.venue as enum ('kalshi', 'polymarket');
create type public.price_format as enum ('cents', 'percent');
create type public.account_kind as enum ('paper', 'kalshi', 'polymarket');
create type public.account_environment as enum ('demo', 'production');
create type public.signing_algorithm as enum ('rsa-pss', 'ed25519');
create type public.account_status as enum ('active', 'invalid', 'disconnected');
create type public.contract_side as enum ('yes', 'no');
create type public.market_status as enum ('upcoming', 'open', 'closed', 'settled');
create type public.order_action as enum ('buy', 'sell');
create type public.order_type as enum ('limit', 'market');
create type public.time_in_force as enum ('gtc', 'gtd', 'ioc', 'fok');
create type public.order_status as enum (
  'pending',
  'resting',
  'partially_filled',
  'filled',
  'canceled',
  'rejected',
  'expired'
);
create type public.alert_condition as enum ('above', 'below');
create type public.alert_status as enum ('active', 'triggered', 'canceled');

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- App profile for one auth.users row. price_format is 56¢ vs 56%.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  price_format public.price_format not null default 'cents',
  default_account_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_len check (char_length(btrim(username)) between 1 and 40)
);

create unique index profiles_username_lower_idx on public.profiles (lower(username));

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

-- Paper account, or a linked Kalshi / Polymarket US account.
-- Exchange secrets are NOT in this table. See account_credentials.
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind public.account_kind not null,
  label text not null,
  environment public.account_environment,
  signing_algorithm public.signing_algorithm,
  starting_cash numeric(14, 2),
  cash numeric(14, 2),
  status public.account_status not null default 'active',
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint accounts_label_len check (char_length(btrim(label)) between 1 and 40),
  constraint accounts_shape check (
    (
      kind = 'paper'
      and environment is null
      and signing_algorithm is null
      and starting_cash is not null
      and cash is not null
    )
    or (
      kind = 'kalshi'
      and environment is not null
      and starting_cash is null
      and cash is null
    )
    or (
      kind = 'polymarket'
      and starting_cash is null
      and cash is null
    )
  )
);

create index accounts_user_id_idx on public.accounts (user_id);

create trigger accounts_set_updated_at
  before update on public.accounts
  for each row
  execute function public.set_updated_at();

-- default_account_id is not a foreign key: accounts already reference profiles,
-- and a second foreign key makes deleting a user fail mid-cascade.
create or replace function public.profiles_default_account_owned()
returns trigger
language plpgsql
as $$
begin
  if new.default_account_id is not null and not exists (
    select 1
    from public.accounts
    where id = new.default_account_id
      and user_id = new.id
  ) then
    raise exception 'default account must belong to this user';
  end if;
  return new;
end;
$$;

create trigger profiles_default_account_owned
  before insert or update on public.profiles
  for each row
  execute function public.profiles_default_account_owned();

-- AES-256-GCM payload, "iv:authTag:ciphertext" (base64). Kept off accounts so a
-- normal account query does not return the secret. Same idea as select: false.
create table public.account_credentials (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  key_id text not null,
  secret text not null
);

-- One Kalshi or Polymarket US market, shared by every user.
-- Quote columns are the last known YES quote. Do not write them on every tick.
create table public.markets (
  id uuid primary key default gen_random_uuid(),
  venue public.venue not null,
  ticker text not null,
  event_ticker text,
  series_ticker text,
  title text not null,
  outcome text,
  category text,
  status public.market_status not null default 'open',
  close_time timestamptz,
  result public.contract_side,
  yes_bid public.contract_price,
  yes_ask public.contract_price,
  last_price public.contract_price,
  volume_24h numeric,
  open_interest numeric,
  quote_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (venue, ticker)
);

create index markets_title_outcome_search_idx on public.markets
  using gin (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(outcome, '')));

create trigger markets_set_updated_at
  before update on public.markets
  for each row
  execute function public.set_updated_at();

-- Kalshi price_ranges bands, or one band from Polymarket orderPriceMinTickSize.
create table public.market_price_ranges (
  market_id uuid not null references public.markets (id) on delete cascade,
  start_price numeric not null,
  end_price numeric not null,
  step numeric not null,
  primary key (market_id, start_price, end_price)
);

create table public.watchlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  slug text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug),
  constraint watchlists_name_len check (char_length(btrim(name)) between 1 and 60),
  constraint watchlists_slug_len check (char_length(btrim(slug)) between 1 and 80)
);

create index watchlists_user_id_idx on public.watchlists (user_id);

create trigger watchlists_set_updated_at
  before update on public.watchlists
  for each row
  execute function public.set_updated_at();

create table public.watchlist_items (
  watchlist_id uuid not null references public.watchlists (id) on delete cascade,
  market_id uuid not null references public.markets (id) on delete cascade,
  note text,
  added_at timestamptz not null default now(),
  primary key (watchlist_id, market_id),
  constraint watchlist_items_note_len check (note is null or char_length(note) <= 280)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  market_id uuid not null references public.markets (id),
  venue_order_id text,
  client_order_id uuid not null unique,
  action public.order_action not null,
  side public.contract_side not null,
  order_type public.order_type not null,
  -- Limit price per contract of `side`. Both venues quote the YES side, so the
  -- API clients translate (buy NO @ 0.45 = sell YES @ 0.55). Null for market orders.
  price public.contract_price,
  quantity numeric not null check (quantity >= 0.01),
  time_in_force public.time_in_force not null default 'gtc',
  expires_at timestamptz,
  status public.order_status not null default 'pending',
  filled_quantity numeric not null default 0,
  average_fill_price public.contract_price,
  fees numeric(14, 4) not null default 0,
  thesis text,
  reject_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_thesis_len check (thesis is null or char_length(thesis) <= 1000),
  constraint orders_limit_price check (
    (order_type = 'market' and price is null)
    or (order_type = 'limit' and price is not null)
  ),
  constraint orders_gtd_expiry check (
    time_in_force <> 'gtd' or expires_at is not null
  )
);

create index orders_user_id_idx on public.orders (user_id);
create index orders_account_id_idx on public.orders (account_id);

create trigger orders_set_updated_at
  before update on public.orders
  for each row
  execute function public.set_updated_at();

create or replace function public.orders_account_owned()
returns trigger
language plpgsql
as $$
begin
  if not exists (
    select 1
    from public.accounts
    where id = new.account_id
      and user_id = new.user_id
  ) then
    raise exception 'order account must belong to the order user';
  end if;
  return new;
end;
$$;

create trigger orders_account_owned
  before insert or update on public.orders
  for each row
  execute function public.orders_account_owned();

create table public.order_fills (
  order_id uuid not null references public.orders (id) on delete cascade,
  price public.contract_price not null,
  quantity numeric not null check (quantity > 0),
  fee numeric(14, 4) not null default 0,
  executed_at timestamptz not null,
  primary key (order_id, executed_at, price, quantity)
);

create table public.paper_positions (
  account_id uuid not null references public.accounts (id) on delete cascade,
  market_id uuid not null references public.markets (id),
  side public.contract_side not null,
  quantity numeric not null check (quantity >= 0),
  average_price public.contract_price not null,
  primary key (account_id, market_id, side)
);

-- Compared with the YES mid price, halfway between the best bid and ask.
create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  market_id uuid not null references public.markets (id),
  condition public.alert_condition not null,
  price public.contract_price not null,
  status public.alert_status not null default 'active',
  note text,
  triggered_at timestamptz,
  triggered_price public.contract_price,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint alerts_note_len check (note is null or char_length(note) <= 280)
);

create index alerts_user_id_idx on public.alerts (user_id);
create index alerts_market_status_idx on public.alerts (market_id, status);

create trigger alerts_set_updated_at
  before update on public.alerts
  for each row
  execute function public.set_updated_at();

-- New auth user → profile + $10,000 paper account, preselected as the default.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_account_id uuid;
  chosen_username text;
begin
  chosen_username := nullif(btrim(new.raw_user_meta_data ->> 'username'), '');
  if chosen_username is null then
    chosen_username := split_part(coalesce(new.email, 'user'), '@', 1);
  end if;
  chosen_username := left(chosen_username, 40);

  if exists (
    select 1 from public.profiles where lower(username) = lower(chosen_username)
  ) then
    chosen_username := left(chosen_username, 31) || '-' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;

  insert into public.profiles (id, username)
  values (new.id, chosen_username);

  insert into public.accounts (user_id, kind, label, starting_cash, cash)
  values (new.id, 'paper', 'Paper', 10000, 10000)
  returning id into new_account_id;

  update public.profiles
  set default_account_id = new_account_id
  where id = new.id;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

revoke all on function public.handle_new_user() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.handle_new_user() to supabase_auth_admin;
  end if;
end $$;

alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.account_credentials enable row level security;
alter table public.markets enable row level security;
alter table public.market_price_ranges enable row level security;
alter table public.watchlists enable row level security;
alter table public.watchlist_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_fills enable row level security;
alter table public.paper_positions enable row level security;
alter table public.alerts enable row level security;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (auth.uid() = id);

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy accounts_own on public.accounts
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy account_credentials_own on public.account_credentials
  for all to authenticated
  using (
    exists (
      select 1 from public.accounts
      where accounts.id = account_credentials.account_id
        and accounts.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.accounts
      where accounts.id = account_credentials.account_id
        and accounts.user_id = auth.uid()
    )
  );

create policy markets_select_public on public.markets
  for select to anon, authenticated
  using (true);

create policy market_price_ranges_select_public on public.market_price_ranges
  for select to anon, authenticated
  using (true);

create policy watchlists_own on public.watchlists
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy watchlist_items_own on public.watchlist_items
  for all to authenticated
  using (
    exists (
      select 1 from public.watchlists
      where watchlists.id = watchlist_items.watchlist_id
        and watchlists.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.watchlists
      where watchlists.id = watchlist_items.watchlist_id
        and watchlists.user_id = auth.uid()
    )
  );

create policy orders_own on public.orders
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy order_fills_own on public.order_fills
  for all to authenticated
  using (
    exists (
      select 1 from public.orders
      where orders.id = order_fills.order_id
        and orders.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.orders
      where orders.id = order_fills.order_id
        and orders.user_id = auth.uid()
    )
  );

create policy paper_positions_own on public.paper_positions
  for all to authenticated
  using (
    exists (
      select 1 from public.accounts
      where accounts.id = paper_positions.account_id
        and accounts.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.accounts
      where accounts.id = paper_positions.account_id
        and accounts.user_id = auth.uid()
    )
  );

create policy alerts_own on public.alerts
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on table
  public.profiles,
  public.accounts,
  public.account_credentials,
  public.markets,
  public.market_price_ranges,
  public.watchlists,
  public.watchlist_items,
  public.orders,
  public.order_fills,
  public.paper_positions,
  public.alerts
from anon, authenticated;

grant select on public.markets, public.market_price_ranges to anon, authenticated;

grant select, insert, update, delete on
  public.profiles,
  public.accounts,
  public.account_credentials,
  public.watchlists,
  public.watchlist_items,
  public.orders,
  public.order_fills,
  public.paper_positions,
  public.alerts
to authenticated;
