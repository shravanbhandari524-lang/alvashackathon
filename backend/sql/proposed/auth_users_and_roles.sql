-- Proposed SQL for Auth Step 1: roles on public.users + Supabase Auth link
-- Apply in Supabase SQL Editor after owner approval.

alter table public.users
  add column if not exists role text not null default 'customer',
  add column if not exists email text,
  add column if not exists auth_user_id uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'users_role_check'
      and conrelid = 'public.users'::regclass
  ) then
    alter table public.users
      add constraint users_role_check check (role in ('customer', 'admin'));
  end if;
end $$;

create unique index if not exists idx_users_email_unique
  on public.users (lower(email))
  where email is not null;

create unique index if not exists idx_users_auth_user_id_unique
  on public.users (auth_user_id)
  where auth_user_id is not null;

-- Promote the seeded Asha Traders store owner row to admin.
update public.users
set role = 'admin'
where id = 'ef07e1bb-168b-4087-a30b-d95df621c62d';

-- After the owner signs up via Email/Password or Google in Supabase Auth,
-- run ONE of the following manually in Supabase SQL Editor to grant admin:
--   update public.users set role = 'admin' where lower(email) = lower('owner@example.com');
-- OR link their auth user directly to the Asha Traders owner row:
--   update public.users
--   set auth_user_id = '<AUTH_USER_UUID>', email = 'owner@example.com', role = 'admin'
--   where id = 'ef07e1bb-168b-4087-a30b-d95df621c62d';
