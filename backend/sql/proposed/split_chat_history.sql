-- Proposed SQL for dedicated role-separated chat history tables:
--   public.admin_chat_history
--   public.customer_chat_history
-- Apply in Supabase SQL Editor after owner approval.

create table if not exists public.admin_chat_history (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  user_id uuid not null references public.users(id) on delete cascade,
  message_role text not null check (message_role in ('user', 'assistant', 'system')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_chat_history_user_session_created
  on public.admin_chat_history (user_id, session_id, created_at asc);

create index if not exists idx_admin_chat_history_user_created
  on public.admin_chat_history (user_id, created_at desc);

create table if not exists public.customer_chat_history (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  user_id uuid not null references public.users(id) on delete cascade,
  message_role text not null check (message_role in ('user', 'assistant', 'system')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_customer_chat_history_user_session_created
  on public.customer_chat_history (user_id, session_id, created_at asc);

create index if not exists idx_customer_chat_history_user_created
  on public.customer_chat_history (user_id, created_at desc);

-- Enable deny-by-default RLS matching isolation_and_rls.sql
alter table public.admin_chat_history enable row level security;
alter table public.customer_chat_history enable row level security;

drop policy if exists "admin_chat_history_own" on public.admin_chat_history;
create policy "admin_chat_history_own" on public.admin_chat_history
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "customer_chat_history_own" on public.customer_chat_history;
create policy "customer_chat_history_own" on public.customer_chat_history
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
