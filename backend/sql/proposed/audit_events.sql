-- Proposed SQL for B1: audit_events table
-- Apply in Supabase SQL Editor after owner approval.

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor text not null,
  role text not null,
  action text not null,
  source text not null default 'backend',
  input_summary jsonb,
  output_summary jsonb,
  status text not null default 'ok'
);

create index if not exists idx_audit_events_created_at
  on public.audit_events (created_at desc);

create index if not exists idx_audit_events_actor
  on public.audit_events (actor);
