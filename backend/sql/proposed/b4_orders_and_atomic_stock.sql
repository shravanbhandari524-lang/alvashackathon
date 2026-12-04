-- Proposed SQL for B4: orders table, transactions.order_id link, and atomic payment/stock RPC.
-- Apply in Supabase SQL Editor after owner approval.

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  customer_name text,
  status text not null default 'pending_payment',
  payment_status text not null default 'pending',
  subtotal numeric not null,
  gst_amount numeric not null default 0,
  total_amount numeric not null,
  currency text not null default 'INR',
  items jsonb not null,
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  invoice_number text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_orders_user_created
  on public.orders (user_id, created_at desc);

alter table public.transactions
  add column if not exists order_id uuid references public.orders(id);

create index if not exists idx_transactions_order_id
  on public.transactions (order_id);

-- Atomically mark an order paid, insert transaction rows, and decrement product stock
-- in a single Postgres transaction. Idempotent when called repeatedly for the same order.
create or replace function public.complete_order_payment(
  p_order_id uuid,
  p_razorpay_payment_id text
)
returns jsonb
language plpgsql
as $$
declare
  v_order public.orders%rowtype;
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty numeric;
  v_rate numeric;
  v_invoice_number text;
begin
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND: Order % not found', p_order_id;
  end if;

  -- Idempotent exit if already paid
  if v_order.payment_status = 'paid' then
    return jsonb_build_object(
      'already_paid', true,
      'order_id', v_order.id,
      'invoice_number', v_order.invoice_number
    );
  end if;

  -- Lock and decrement each ordered product atomically
  for v_item in select * from jsonb_array_elements(v_order.items)
  loop
    v_qty := (v_item->>'quantity')::numeric;
    v_rate := (v_item->>'unitPrice')::numeric;

    select * into v_product
    from public.products
    where id = (v_item->>'productId')::uuid
    for update;

    if not found or coalesce(v_product.is_deleted, false) = true or v_product.deleted_at is not null then
      raise exception 'PRODUCT_NOT_FOUND: Product % unavailable', coalesce(v_item->>'productName', v_item->>'productId');
    end if;

    if coalesce(v_product.current_stock, 0) < v_qty then
      raise exception 'INSUFFICIENT_STOCK: % has only % left (requested %)',
        v_product.name, coalesce(v_product.current_stock, 0), v_qty;
    end if;

    update public.products
    set current_stock = current_stock - v_qty
    where id = v_product.id;

    insert into public.transactions (
      user_id,
      product_id,
      customer_name,
      qty,
      rate,
      status,
      payment_status,
      order_id
    )
    values (
      v_order.user_id,
      v_product.id,
      v_order.customer_name,
      v_qty,
      v_rate,
      'paid',
      'paid',
      v_order.id
    );
  end loop;

  v_invoice_number := coalesce(
    v_order.invoice_number,
    'INV-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYYMMDD') || '-' || upper(left(replace(v_order.id::text, '-', ''), 6))
  );

  update public.orders
  set
    status = 'paid',
    payment_status = 'paid',
    razorpay_payment_id = coalesce(p_razorpay_payment_id, razorpay_payment_id),
    invoice_number = v_invoice_number,
    paid_at = coalesce(paid_at, now())
  where id = v_order.id;

  return jsonb_build_object(
    'already_paid', false,
    'order_id', v_order.id,
    'invoice_number', v_invoice_number
  );
end;
$$;
