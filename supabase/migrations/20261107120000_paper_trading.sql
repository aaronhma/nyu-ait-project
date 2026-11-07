-- Paper trading. Orders fill against live Kalshi / Polymarket US quotes, which
-- only the server sees, so the server places every paper trade through the
-- functions below with the secret key. Signed-in users can read their trading
-- records and edit thesis notes, but cannot write money, orders or positions.
-- Safe to run more than once.

-- Cash is kept to the hundredth of a cent, so 3 contracts at 55.67¢ cost
-- exactly $1.6701 and no rounding leaks into the balance.
alter table public.accounts alter column cash type numeric(16, 4);

-- 1. Users read trades; the server writes them. -------------------------------

revoke insert, update, delete
  on public.accounts, public.orders, public.order_fills, public.paper_positions
  from authenticated;
grant update (thesis) on public.orders to authenticated;

-- 2. Payouts from settled markets, for the trade journal. ---------------------

create table if not exists public.paper_settlements (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  market_id uuid not null references public.markets (id),
  side public.contract_side not null,
  quantity numeric not null check (quantity > 0),
  -- Paid per contract of `side`: 1 for the winning side, 0 for the losing side.
  price public.contract_price not null,
  settled_at timestamptz not null default now()
);

create index if not exists paper_settlements_account_id_idx
  on public.paper_settlements (account_id);

alter table public.paper_settlements enable row level security;

drop policy if exists paper_settlements_select_own on public.paper_settlements;
create policy paper_settlements_select_own on public.paper_settlements
  for select to authenticated
  using (
    exists (
      select 1 from public.accounts
      where accounts.id = paper_settlements.account_id
        and accounts.user_id = auth.uid()
    )
  );

revoke all on table public.paper_settlements from anon, authenticated;
grant select on public.paper_settlements to authenticated;

-- 3. Trading. ------------------------------------------------------------------
-- Each function locks the account row before reading cash or positions, so
-- trades on one account run one at a time and their checks cannot race.

-- Cash not already promised to resting buy orders.
create or replace function public.paper_available_cash(p_account uuid, p_skip_order uuid)
returns numeric
language sql
stable
set search_path = public
as $$
  select accounts.cash - coalesce((
    select sum((orders.quantity - orders.filled_quantity) * orders.price)
    from orders
    where orders.account_id = p_account
      and orders.action = 'buy'
      and orders.status = 'resting'
      and orders.id is distinct from p_skip_order
  ), 0)
  from accounts
  where accounts.id = p_account;
$$;

-- Contracts held and not already promised to resting sell orders.
create or replace function public.paper_available_quantity(
  p_account uuid,
  p_market uuid,
  p_side public.contract_side,
  p_skip_order uuid
)
returns numeric
language sql
stable
set search_path = public
as $$
  select coalesce((
    select quantity from paper_positions
    where account_id = p_account and market_id = p_market and side = p_side
  ), 0) - coalesce((
    select sum(quantity - filled_quantity) from orders
    where account_id = p_account
      and market_id = p_market
      and side = p_side
      and action = 'sell'
      and status = 'resting'
      and id is distinct from p_skip_order
  ), 0);
$$;

-- Records a full fill of an order and moves its cash and contracts.
-- Callers hold the account lock.
create or replace function public.paper_apply_fill(p_order uuid, p_price numeric, p_fee numeric)
returns void
language plpgsql
set search_path = public
as $$
declare
  o orders;
begin
  select * into strict o from orders where id = p_order;

  insert into order_fills (order_id, price, quantity, fee, executed_at)
  values (o.id, p_price, o.quantity, p_fee, now());

  if o.action = 'buy' then
    update accounts set cash = cash - (o.quantity * p_price + p_fee) where id = o.account_id;
    insert into paper_positions as held (account_id, market_id, side, quantity, average_price)
    values (o.account_id, o.market_id, o.side, o.quantity, p_price)
    on conflict (account_id, market_id, side) do update set
      average_price = (held.quantity * held.average_price + excluded.quantity * excluded.average_price)
        / (held.quantity + excluded.quantity),
      quantity = held.quantity + excluded.quantity;
  else
    update accounts set cash = cash + (o.quantity * p_price - p_fee) where id = o.account_id;
    update paper_positions set quantity = quantity - o.quantity
    where account_id = o.account_id and market_id = o.market_id and side = o.side;
    delete from paper_positions
    where account_id = o.account_id and market_id = o.market_id and side = o.side and quantity = 0;
  end if;
end;
$$;

-- Places an order. With a fill price it fills now in full; without one it
-- rests until paper_fill_resting fills it. Returns the new order's id.
create or replace function public.paper_place_order(
  p_user uuid,
  p_account uuid,
  p_market uuid,
  p_client_order_id uuid,
  p_action public.order_action,
  p_side public.contract_side,
  p_order_type public.order_type,
  p_limit_price numeric,
  p_quantity numeric,
  p_time_in_force public.time_in_force,
  p_thesis text,
  p_fill_price numeric,
  p_fee numeric,
  p_cancel_resting_sells boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_order uuid;
begin
  perform 1 from accounts
  where id = p_account and user_id = p_user and kind = 'paper' and status = 'active'
  for update;
  if not found then
    raise exception 'paper_account_unavailable';
  end if;

  -- Closing a position replaces the resting sells on it.
  if p_cancel_resting_sells and p_action = 'sell' then
    update orders set status = 'canceled', reject_reason = 'Replaced by closing the position.'
    where account_id = p_account and market_id = p_market and side = p_side
      and action = 'sell' and status = 'resting';
  end if;

  if p_action = 'buy' then
    if paper_available_cash(p_account, null)
        < p_quantity * coalesce(p_fill_price, p_limit_price) + p_fee then
      raise exception 'insufficient_cash';
    end if;
  elsif paper_available_quantity(p_account, p_market, p_side, null) < p_quantity then
    raise exception 'insufficient_position';
  end if;

  insert into orders (
    user_id, account_id, market_id, client_order_id, action, side, order_type, price,
    quantity, time_in_force, status, filled_quantity, average_fill_price, fees, thesis
  )
  values (
    p_user, p_account, p_market, p_client_order_id, p_action, p_side, p_order_type, p_limit_price,
    p_quantity, p_time_in_force,
    case when p_fill_price is null then 'resting' else 'filled' end::order_status,
    case when p_fill_price is null then 0 else p_quantity end,
    p_fill_price,
    case when p_fill_price is null then 0 else p_fee end,
    nullif(btrim(p_thesis), '')
  )
  returning id into new_order;

  if p_fill_price is not null then
    perform paper_apply_fill(new_order, p_fill_price, p_fee);
  end if;
  return new_order;
end;
$$;

-- Fills a resting order at p_price, or cancels it if the cash or contracts it
-- needs are gone. Returns the order's status afterwards.
create or replace function public.paper_fill_resting(p_order uuid, p_price numeric, p_fee numeric)
returns public.order_status
language plpgsql
security definer
set search_path = public
as $$
declare
  o orders;
begin
  select * into o from orders where id = p_order;
  if not found then
    return null;
  end if;
  -- Account first, then the order: the same lock order as paper_place_order.
  perform 1 from accounts where id = o.account_id for update;
  select * into o from orders where id = p_order for update;
  if o.status <> 'resting' then
    return o.status;
  end if;

  if (o.action = 'buy'
        and paper_available_cash(o.account_id, o.id) < o.quantity * p_price + p_fee)
     or (o.action = 'sell'
        and paper_available_quantity(o.account_id, o.market_id, o.side, o.id) < o.quantity) then
    update orders set status = 'canceled',
      reject_reason = case o.action
        when 'buy' then 'Not enough cash when the price was reached.'
        else 'Not enough contracts when the price was reached.'
      end
    where id = o.id;
    return 'canceled';
  end if;

  update orders
  set status = 'filled', filled_quantity = quantity, average_fill_price = p_price, fees = p_fee
  where id = o.id;
  perform paper_apply_fill(o.id, p_price, p_fee);
  return 'filled';
end;
$$;

-- Pays out every paper position in a resolved market. p_yes_price is what one
-- YES contract settled at (usually 1 or 0); NO contracts get the rest.
-- Returns the number of positions settled.
create or replace function public.paper_settle_market(p_market uuid, p_yes_price numeric)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  holder uuid;
  pos paper_positions;
  payout numeric;
  settled integer := 0;
begin
  for holder in
    select distinct account_id from paper_positions where market_id = p_market order by account_id
  loop
    perform 1 from accounts where id = holder for update;
    for pos in select * from paper_positions where account_id = holder and market_id = p_market loop
      payout := case pos.side when 'yes' then p_yes_price else 1 - p_yes_price end;
      update accounts set cash = cash + pos.quantity * payout where id = holder;
      insert into paper_settlements (account_id, market_id, side, quantity, price)
      values (holder, p_market, pos.side, pos.quantity, payout);
      settled := settled + 1;
    end loop;
    delete from paper_positions where account_id = holder and market_id = p_market;
  end loop;

  update orders set status = 'canceled', reject_reason = 'The market settled.'
  where market_id = p_market and status = 'resting';

  update markets set
    status = 'settled',
    result = case p_yes_price when 1 then 'yes' when 0 then 'no' end::contract_side
  where id = p_market;

  return settled;
end;
$$;

revoke all on function public.paper_available_cash(uuid, uuid) from public, anon, authenticated;
revoke all on function public.paper_available_quantity(uuid, uuid, public.contract_side, uuid)
  from public, anon, authenticated;
revoke all on function public.paper_apply_fill(uuid, numeric, numeric) from public, anon, authenticated;
revoke all on function public.paper_place_order(
  uuid, uuid, uuid, uuid, public.order_action, public.contract_side, public.order_type, numeric,
  numeric, public.time_in_force, text, numeric, numeric, boolean
) from public, anon, authenticated;
revoke all on function public.paper_fill_resting(uuid, numeric, numeric) from public, anon, authenticated;
revoke all on function public.paper_settle_market(uuid, numeric) from public, anon, authenticated;

grant execute on function public.paper_place_order(
  uuid, uuid, uuid, uuid, public.order_action, public.contract_side, public.order_type, numeric,
  numeric, public.time_in_force, text, numeric, numeric, boolean
) to service_role;
grant execute on function public.paper_fill_resting(uuid, numeric, numeric) to service_role;
grant execute on function public.paper_settle_market(uuid, numeric) to service_role;
