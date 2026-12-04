-- Proposed SQL for B5: complaints, returns, approvals, and chat_sessions tables.
-- Apply in Supabase SQL Editor after owner approval.

create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  requested_by text not null,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  decision_note text,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  order_id uuid not null,
  item_name text not null,
  issue text not null,
  status text not null default 'open',
  admin_reply text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.returns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  order_id uuid not null,
  kind text not null,
  item_name text,
  reason text not null,
  policy_citation text,
  status text not null default 'pending_approval',
  approval_id uuid references public.approvals(id),
  created_at timestamptz not null default now()
);

create table if not exists public.chat_sessions (
  session_id text primary key,
  role text not null,
  user_id text,
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists idx_complaints_user_created on public.complaints (user_id, created_at desc);
create index if not exists idx_returns_user_created on public.returns (user_id, created_at desc);
create index if not exists idx_approvals_status_created on public.approvals (status, created_at desc);
