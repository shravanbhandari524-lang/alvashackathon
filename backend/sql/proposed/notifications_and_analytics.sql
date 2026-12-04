-- Proposed SQL for V1: notifications, push_subscriptions, daily_summaries,
-- soft archival (archived_at), product category, and return unit quantity tracking.
-- Apply in Supabase SQL Editor after owner approval.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_read_created
  on public.notifications (user_id, read_at, created_at desc);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user
  on public.push_subscriptions (user_id);

create table if not exists public.daily_summaries (
  date date primary key,
  data jsonb not null default '{}'::jsonb,
  generated_at timestamptz not null default now()
);

alter table public.complaints
  add column if not exists archived_at timestamptz;

alter table public.returns
  add column if not exists archived_at timestamptz,
  add column if not exists quantity numeric not null default 1;

alter table public.products
  add column if not exists category text;

alter table public.orders
  add column if not exists fulfillment_history jsonb not null default '[]'::jsonb;

create index if not exists idx_complaints_archived_at
  on public.complaints (archived_at, created_at desc);

create index if not exists idx_returns_archived_at
  on public.returns (archived_at, created_at desc);

-- Enable deny-by-default RLS on new application tables, matching isolation_and_rls.sql
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.daily_summaries enable row level security;

drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "push_subscriptions_own" on public.push_subscriptions;
create policy "push_subscriptions_own" on public.push_subscriptions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
