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
