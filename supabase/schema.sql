create table if not exists public.policy_stock_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  policy_type text not null check (
    policy_type in (
      'Privacy Policy',
      'Motorcycle Policy',
      'Tricycle Policy',
      'Truck Policy'
    )
  ),
  quantity integer not null check (quantity > 0),
  recorded_at timestamptz not null default now()
);

alter table public.policy_stock_records enable row level security;

grant select, insert, update, delete
  on table public.policy_stock_records
  to authenticated;

drop policy if exists "Users can view their own policy stock records"
  on public.policy_stock_records;
create policy "Users can view their own policy stock records"
  on public.policy_stock_records for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own policy stock records"
  on public.policy_stock_records;
create policy "Users can add their own policy stock records"
  on public.policy_stock_records for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own policy stock records"
  on public.policy_stock_records;
create policy "Users can update their own policy stock records"
  on public.policy_stock_records for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own policy stock records"
  on public.policy_stock_records;
create policy "Users can delete their own policy stock records"
  on public.policy_stock_records for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists policy_stock_records_user_recorded_at_idx
  on public.policy_stock_records (user_id, recorded_at desc);

create table if not exists public.policy_outgoing_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null default current_date,
  client_name text not null check (char_length(trim(client_name)) between 1 and 120),
  product text not null check (
    product in (
      'Privacy Policy',
      'Motorcycle Policy',
      'Tricycle Policy',
      'Truck Policy'
    )
  ),
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  srp_cost_amount numeric(12, 2) not null check (srp_cost_amount >= 0),
  total_amount numeric(14, 2) generated always as (quantity * srp_cost_amount) stored,
  remarks text not null default 'Unpaid' check (remarks in ('Paid', 'Unpaid'))
);

alter table public.policy_outgoing_records
  drop column if exists total_amount;
alter table public.policy_outgoing_records
  add column total_amount numeric(14, 2)
    generated always as (quantity * srp_cost_amount) stored;

alter table public.policy_outgoing_records enable row level security;

grant select, insert, update, delete
  on table public.policy_outgoing_records
  to authenticated;

drop policy if exists "Users can view their own policy outgoing records"
  on public.policy_outgoing_records;
create policy "Users can view their own policy outgoing records"
  on public.policy_outgoing_records for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own policy outgoing records"
  on public.policy_outgoing_records;
create policy "Users can add their own policy outgoing records"
  on public.policy_outgoing_records for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own policy outgoing records"
  on public.policy_outgoing_records;
create policy "Users can update their own policy outgoing records"
  on public.policy_outgoing_records for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own policy outgoing records"
  on public.policy_outgoing_records;
create policy "Users can delete their own policy outgoing records"
  on public.policy_outgoing_records for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists policy_outgoing_records_user_date_idx
  on public.policy_outgoing_records (user_id, date desc);

create or replace function public.check_policy_stock_before_outgoing()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  incoming_quantity integer;
  outgoing_quantity integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.user_id::text || ':' || new.product, 0)
  );

  select coalesce(sum(quantity), 0)::integer
    into incoming_quantity
    from public.policy_stock_records
    where user_id = new.user_id and policy_type = new.product;

  select coalesce(sum(quantity), 0)::integer
    into outgoing_quantity
    from public.policy_outgoing_records
    where user_id = new.user_id
      and product = new.product
      and id <> new.id;

  if incoming_quantity - outgoing_quantity < new.quantity then
    raise exception 'Outgoing quantity exceeds available stock for %', new.product
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists check_policy_stock_before_outgoing
  on public.policy_outgoing_records;
create trigger check_policy_stock_before_outgoing
  before insert or update on public.policy_outgoing_records
  for each row
  execute function public.check_policy_stock_before_outgoing();
