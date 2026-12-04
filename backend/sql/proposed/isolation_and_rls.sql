-- Proposed SQL for Step 2: chat_messages table + deny-by-default Row Level Security (RLS)
-- Apply in Supabase SQL Editor after owner approval.

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id text not null references public.chat_sessions(session_id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null check (role in ('customer', 'admin')),
  message_role text not null check (message_role in ('user', 'assistant', 'system')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_session_created
  on public.chat_messages (session_id, created_at asc);

create index if not exists idx_chat_messages_user_created
  on public.chat_messages (user_id, created_at desc);

-- Enable deny-by-default RLS on every application table.
-- Backend uses the server-side service/secret key; direct browser clients cannot read other users' rows.
alter table public.users enable row level security;
alter table public.products enable row level security;
alter table public.product_alias enable row level security;
alter table public.transactions enable row level security;
alter table public.orders enable row level security;
alter table public.complaints enable row level security;
alter table public.returns enable row level security;
alter table public.approvals enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.audit_events enable row level security;
alter table public.policy_chunks enable row level security;

-- Owner-scoped read policies for authenticated Supabase users (no cross-user reads possible)
drop policy if exists "users_select_own" on public.users;
create policy "users_select_own" on public.users
  for select to authenticated
  using (id = auth.uid() or auth_user_id = auth.uid());

drop policy if exists "orders_select_own" on public.orders;
create policy "orders_select_own" on public.orders
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "transactions_select_own" on public.transactions;
create policy "transactions_select_own" on public.transactions
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "complaints_select_own" on public.complaints;
create policy "complaints_select_own" on public.complaints
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "returns_select_own" on public.returns;
create policy "returns_select_own" on public.returns
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "chat_sessions_own" on public.chat_sessions;
create policy "chat_sessions_own" on public.chat_sessions
  for all to authenticated
  using (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

drop policy if exists "chat_messages_own" on public.chat_messages;
create policy "chat_messages_own" on public.chat_messages
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "products_read_authenticated" on public.products;
create policy "products_read_authenticated" on public.products
  for select to authenticated
  using (coalesce(is_deleted, false) = false);
