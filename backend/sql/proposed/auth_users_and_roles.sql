-- Proposed SQL for Direct Auth: roles, email/password, and Google OAuth link on public.users
-- Apply in Supabase SQL Editor after owner approval.

alter table public.users
  add column if not exists role text not null default 'customer',
  add column if not exists email text,
  add column if not exists password_hash text,
  add column if not exists google_id text,
  add column if not exists updated_at timestamptz not null default now();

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

create unique index if not exists idx_users_google_id_unique
  on public.users (google_id)
  where google_id is not null;

-- Promote the seeded Asha Traders store owner row to admin.
-- The backend sets the initial password hash from ADMIN_DEFAULT_EMAIL + ADMIN_DEFAULT_PASSWORD
-- on startup if password_hash is still null; both user and admin can update their password via /account.
update public.users
set role = 'admin',
    email = coalesce(email, 'owner@ashatraders.in')
where id = 'ef07e1bb-168b-4087-a30b-d95df621c62d';
