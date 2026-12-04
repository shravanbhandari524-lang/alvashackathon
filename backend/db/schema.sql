create table users (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  owner_name text,
  phone text
);

create table products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id),
  name text not null,
  unit text,
  current_stock numeric default 0
);

create table transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id),
  product_id uuid references products(id),
  customer_name text,
  qty numeric,
  rate numeric,
  created_at timestamptz default now()
);