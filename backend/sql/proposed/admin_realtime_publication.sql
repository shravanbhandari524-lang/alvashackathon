-- Proposed SQL: enable Supabase Realtime postgres_changes on core admin tables.
-- Apply in Supabase SQL Editor after owner approval if any table does not yet emit
-- live postgres_changes events when edited directly in Supabase.

do $$
declare
  tbl text;
  tables text[] := array[
    'orders',
    'transactions',
    'products',
    'product_alias',
    'complaints',
    'returns',
    'approvals',
    'users'
  ];
begin
  foreach tbl in array tables loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then
        null;
      when undefined_table then
        null;
    end;
  end loop;
end $$;
