-- Proposed SQL for Step 4 & Step 6: Razorpay test-mode refunds, idempotent stock restore RPC, and pending_payment expiry.
-- Apply in Supabase SQL Editor after owner approval.

alter table public.orders
  add column if not exists refund_id text,
  add column if not exists refund_status text,
  add column if not exists refund_amount numeric,
  add column if not exists refunded_at timestamptz,
  add column if not exists stock_restored boolean not null default false,
  add column if not exists expires_at timestamptz;

alter table public.returns
  add column if not exists refund_id text,
  add column if not exists refund_status text,
  add column if not exists refund_amount numeric,
  add column if not exists refunded_at timestamptz;

create unique index if not exists idx_orders_refund_id_unique
  on public.orders (refund_id)
  where refund_id is not null;

-- Idempotently restore stock once for a paid order after an approved refund/cancellation.
create or replace function public.restore_order_stock(p_order_id uuid)
returns jsonb
language plpgsql
as $$
declare
  v_order public.orders%rowtype;
  v_item jsonb;
  v_qty numeric;
begin
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND: Order % not found', p_order_id;
  end if;

  if coalesce(v_order.stock_restored, false) = true then
    return jsonb_build_object(
      'already_restored', true,
      'order_id', v_order.id
    );
  end if;

  for v_item in select * from jsonb_array_elements(v_order.items)
  loop
    v_qty := (v_item->>'quantity')::numeric;
    update public.products
    set current_stock = coalesce(current_stock, 0) + v_qty
    where id = (v_item->>'productId')::uuid;
  end loop;

  update public.orders
  set stock_restored = true
  where id = v_order.id;

  return jsonb_build_object(
    'already_restored', false,
    'order_id', v_order.id
  );
end;
$$;
