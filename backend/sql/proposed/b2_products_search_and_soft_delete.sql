-- Proposed SQL for B2: pg_trgm search indexes, unit_price, soft-delete flag,
-- and order/payment status columns on transactions.
-- Apply in Supabase SQL Editor after owner approval.

create extension if not exists pg_trgm;

alter table public.products
  add column if not exists unit_price numeric default 0,
  add column if not exists is_deleted boolean not null default false,
  add column if not exists deleted_at timestamptz,
  add column if not exists low_stock_threshold numeric not null default 10;

create index if not exists idx_products_name_trgm
  on public.products using gin (name gin_trgm_ops);

create index if not exists idx_products_name_fts
  on public.products using gin (to_tsvector('simple', name));

create index if not exists idx_product_alias_norm_trgm
  on public.product_alias using gin (alias_norm gin_trgm_ops);

alter table public.transactions
  add column if not exists status text not null default 'recorded',
  add column if not exists payment_status text not null default 'pending';
