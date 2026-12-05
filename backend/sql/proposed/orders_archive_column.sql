-- Proposed SQL: soft-archive column for paid orders and delete policy for notifications.
-- Preserves paid transactions, invoices, and revenue analytics in Supabase while
-- hiding archived paid orders from active order lists.
-- Owner applies this in Supabase SQL Editor after approval.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_archived_at
  ON public.orders (archived_at, created_at DESC);

DROP POLICY IF EXISTS "notifications_delete_own" ON public.notifications;
CREATE POLICY "notifications_delete_own" ON public.notifications
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());
