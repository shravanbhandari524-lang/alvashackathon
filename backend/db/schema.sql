create table users (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  owner_name text,
  phone text,
  preferred_language text default 'en',
  gstin text,
  created_at timestamptz default now()
);

create table products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id),
  name text not null,
  aliases text[] default '{}',
  unit text,
  sale_price numeric,
  current_stock numeric default 0,
  reorder_level numeric default 0
);

create table transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id),
  type text check (type in ('quotation','sale','purchase')),
  customer_name text,
  customer_phone text,
  status text default 'draft',
  total numeric default 0,
  paid_amount numeric default 0,
  source text,
  raw_input text,
  transcript text,
  extracted_json jsonb,
  confidence numeric,
  created_at timestamptz default now()
);

create table transaction_items (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid references transactions(id) on delete cascade,
  product_id uuid references products(id),
  qty numeric,
  rate numeric
);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id),
  category text,
  amount numeric,
  payment_mode text,
  note text,
  date date default current_date
);

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  entity_type text,
  entity_id uuid,
  action text,
  before_json jsonb,
  after_json jsonb,
  actor text,
  created_at timestamptz default now()
);