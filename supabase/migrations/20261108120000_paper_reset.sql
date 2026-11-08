-- Resetting a paper account: back to $10,000 with no orders, fills, positions,
-- payouts or journal, as if it had just been opened. Only the server calls it,
-- with the secret key, after checking who is signed in.
-- Safe to run more than once.

create or replace function public.paper_reset_account(p_user uuid, p_account uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- The same lock trades take first, so a reset never interleaves with a fill.
  perform 1 from accounts
  where id = p_account and user_id = p_user and kind = 'paper'
  for update;
  if not found then
    raise exception 'paper_account_unavailable';
  end if;

  -- Fills go with their orders (on delete cascade). The thesis notes that make
  -- up the trade journal live on the orders, so they go too.
  delete from orders where account_id = p_account;
  delete from paper_positions where account_id = p_account;
  delete from paper_settlements where account_id = p_account;

  update accounts
  set cash = 10000, starting_cash = 10000, status = 'active'
  where id = p_account;
end;
$$;

revoke all on function public.paper_reset_account(uuid, uuid) from public, anon, authenticated;
grant execute on function public.paper_reset_account(uuid, uuid) to service_role;
