create table if not exists public.insurance_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null default current_date,
  client_name text not null check (char_length(client_name) between 1 and 120),
  product text not null check (char_length(product) between 1 and 160),
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  srp_cost_amount numeric(12, 2) not null default 0 check (srp_cost_amount >= 0),
  total_amount numeric(14, 2) not null check (total_amount >= 0),
  remarks text not null default 'Unpaid' check (remarks in ('Paid', 'Unpaid')),
  created_at timestamptz not null default now()
);

alter table public.insurance_records enable row level security;

create policy "Users can view their own insurance records"
  on public.insurance_records for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can add their own insurance records"
  on public.insurance_records for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own insurance records"
  on public.insurance_records for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own insurance records"
  on public.insurance_records for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists insurance_records_user_date_idx
  on public.insurance_records (user_id, date desc);
