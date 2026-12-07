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
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  recorded_at timestamptz not null default now()
);

alter table public.policy_stock_records
  add column if not exists unit_price numeric(12, 2) not null default 0
    check (unit_price >= 0);
alter table public.policy_stock_records
  alter column unit_price drop default;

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
  stock_record_id uuid references public.policy_stock_records (id) on delete restrict,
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
  add column if not exists stock_record_id uuid
    references public.policy_stock_records (id) on delete restrict;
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
create index if not exists policy_outgoing_records_user_stock_idx
  on public.policy_outgoing_records (user_id, stock_record_id);

create or replace function public.check_policy_stock_before_outgoing()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  stock_policy text;
  stock_price numeric(12, 2);
  stock_quantity integer;
  stock_recorded_at timestamptz;
  outgoing_for_stock integer;
  unassigned_outgoing_quantity integer;
  remaining_before_stock integer;
  available_stock_quantity integer;
begin
  if new.stock_record_id is null then
    raise exception 'A stock batch must be selected for outgoing items'
      using errcode = '23514';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.user_id::text || ':' || new.product, 0)
  );

  select policy_type, unit_price, quantity, recorded_at
    into stock_policy, stock_price, stock_quantity, stock_recorded_at
    from public.policy_stock_records
    where id = new.stock_record_id and user_id = new.user_id
    for update;

  if not found then
    raise exception 'Selected stock batch was not found'
      using errcode = '23503';
  end if;
  if stock_policy <> new.product then
    raise exception 'Outgoing product does not match the selected stock batch'
      using errcode = '23514';
  end if;

  select coalesce(sum(quantity), 0)::integer
    into outgoing_for_stock
    from public.policy_outgoing_records
    where stock_record_id = new.stock_record_id
      and id <> new.id;

  select coalesce(sum(quantity), 0)::integer
    into unassigned_outgoing_quantity
    from public.policy_outgoing_records
    where user_id = new.user_id
      and product = new.product
      and stock_record_id is null
      and id <> new.id;

  select coalesce(sum(greatest(stock.quantity - coalesce(linked.quantity, 0), 0)), 0)::integer
    into remaining_before_stock
    from public.policy_stock_records as stock
    left join (
      select stock_record_id, sum(quantity)::integer as quantity
        from public.policy_outgoing_records
        where user_id = new.user_id
          and stock_record_id is not null
          and id <> new.id
        group by stock_record_id
    ) as linked on linked.stock_record_id = stock.id
    where stock.user_id = new.user_id
      and stock.policy_type = new.product
      and (stock.recorded_at, stock.id) < (stock_recorded_at, new.stock_record_id);

  available_stock_quantity := greatest(
    stock_quantity - outgoing_for_stock -
      greatest(unassigned_outgoing_quantity - remaining_before_stock, 0),
    0
  );
  if available_stock_quantity < new.quantity then
    raise exception 'Outgoing quantity exceeds available stock in the selected batch'
      using errcode = '23514';
  end if;

  new.unit_price := stock_price;
  return new;
end;
$$;

drop trigger if exists check_policy_stock_before_outgoing
  on public.policy_outgoing_records;
create trigger check_policy_stock_before_outgoing
  before insert or update on public.policy_outgoing_records
  for each row
  execute function public.check_policy_stock_before_outgoing();

create table if not exists public.credit_debit_customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  contact_number text check (contact_number is null or char_length(contact_number) <= 40),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

alter table public.credit_debit_customers enable row level security;

grant select, insert
  on table public.credit_debit_customers
  to authenticated;

drop policy if exists "Users can view their own credit-debit customers"
  on public.credit_debit_customers;
create policy "Users can view their own credit-debit customers"
  on public.credit_debit_customers for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own credit-debit customers"
  on public.credit_debit_customers;
create policy "Users can add their own credit-debit customers"
  on public.credit_debit_customers for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create index if not exists credit_debit_customers_user_name_idx
  on public.credit_debit_customers (user_id, name);

create table if not exists public.credit_debit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  customer_id uuid,
  customer_name text not null check (char_length(trim(customer_name)) between 1 and 120),
  gave_amount numeric(14, 2),
  received_amount numeric(14, 2),
  notes text check (notes is null or char_length(notes) <= 1000),
  transaction_at timestamptz not null default now(),
  due_date date,
  created_at timestamptz not null default now(),
  constraint credit_debit_transactions_amounts_check check (
    (gave_amount is null or gave_amount > 0)
    and (received_amount is null or received_amount > 0)
    and (gave_amount is not null or received_amount is not null)
  ),
  constraint credit_debit_transactions_customer_fkey
    foreign key (user_id, customer_id)
    references public.credit_debit_customers (user_id, id)
);

alter table public.credit_debit_transactions
  add column if not exists gave_amount numeric(14, 2),
  add column if not exists received_amount numeric(14, 2);

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'credit_debit_transactions'
      and column_name = 'direction'
  ) and exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'credit_debit_transactions'
      and column_name = 'amount'
  ) then
    update public.credit_debit_transactions
      set gave_amount = case when direction = 'gave' then amount else gave_amount end,
          received_amount = case when direction = 'received' then amount else received_amount end
      where gave_amount is null and received_amount is null;
  end if;
end;
$$;

alter table public.credit_debit_transactions
  drop column if exists direction,
  drop column if exists amount,
  drop constraint if exists credit_debit_transactions_amounts_check,
  add constraint credit_debit_transactions_amounts_check check (
    (gave_amount is null or gave_amount > 0)
    and (received_amount is null or received_amount > 0)
    and (gave_amount is not null or received_amount is not null)
  );

alter table public.credit_debit_transactions enable row level security;

grant select, insert
  on table public.credit_debit_transactions
  to authenticated;
grant update, delete
  on table public.credit_debit_transactions
  to authenticated;

drop policy if exists "Users can view their own credit-debit transactions"
  on public.credit_debit_transactions;
create policy "Users can view their own credit-debit transactions"
  on public.credit_debit_transactions for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own credit-debit transactions"
  on public.credit_debit_transactions;
create policy "Users can add their own credit-debit transactions"
  on public.credit_debit_transactions for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own credit-debit transactions"
  on public.credit_debit_transactions;
create policy "Users can update their own credit-debit transactions"
  on public.credit_debit_transactions for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own credit-debit transactions"
  on public.credit_debit_transactions;
create policy "Users can delete their own credit-debit transactions"
  on public.credit_debit_transactions for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists credit_debit_transactions_user_date_idx
  on public.credit_debit_transactions (user_id, transaction_at desc);

create table if not exists public.cashbook_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  direction text not null check (direction in ('cashin', 'cashout')),
  amount numeric(14, 2) not null check (amount > 0),
  notes text check (notes is null or char_length(notes) <= 1000),
  transaction_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.cashbook_transactions enable row level security;

grant select, insert
  on table public.cashbook_transactions
  to authenticated;
grant update, delete
  on table public.cashbook_transactions
  to authenticated;

drop policy if exists "Users can view their own cashbook transactions"
  on public.cashbook_transactions;
create policy "Users can view their own cashbook transactions"
  on public.cashbook_transactions for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own cashbook transactions"
  on public.cashbook_transactions;
create policy "Users can add their own cashbook transactions"
  on public.cashbook_transactions for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own cashbook transactions"
  on public.cashbook_transactions;
create policy "Users can update their own cashbook transactions"
  on public.cashbook_transactions for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own cashbook transactions"
  on public.cashbook_transactions;
create policy "Users can delete their own cashbook transactions"
  on public.cashbook_transactions for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists cashbook_transactions_user_date_idx
  on public.cashbook_transactions (user_id, transaction_at desc);
