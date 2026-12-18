-- CODECRAFT — per-user progress, course assignments, and a super-admin role.
-- Run this ONCE in the Supabase project (SQL Editor) for uceghhgvoxqlubnjdcsi,
-- AFTER the submissions table from README.md already exists.
--
-- What it sets up:
--   profiles      one row per user, with a role (learner | admin) and name.
--   enrollments   which courses an admin has assigned to a user.
--   submissions   gains a user_id so a submission is tied to who sent it.
--                 "Progress" is DERIVED from submissions: a week counts as done
--                 once the learner has submitted it. There is no separate table.
--
--   RLS so a learner sees ONLY their own rows, and an admin sees everyone's.
--
-- It is safe to re-run: every statement is guarded.

begin;

-- ---------------------------------------------------------------------------
-- 1. profiles: identity + role, one row per auth user
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text,
  full_name  text,
  role       text not null default 'learner' check (role in ('learner', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Admin check as a SECURITY DEFINER function so the profiles policies below can
-- call it WITHOUT recursing into their own RLS (the function reads the table as
-- its owner, bypassing RLS).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- A user reads their own profile; an admin reads everyone's.
drop policy if exists "read own or admin all" on public.profiles;
create policy "read own or admin all"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_admin());

-- A signed-in user may create their OWN profile row if the trigger missed it,
-- but only as a learner (the check blocks self-promotion to admin).
drop policy if exists "insert own learner profile" on public.profiles;
create policy "insert own learner profile"
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid() and role = 'learner');

-- Only an admin may change a profile (e.g. set someone's role or name).
drop policy if exists "admin updates profiles" on public.profiles;
create policy "admin updates profiles"
  on public.profiles for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- A user may update their OWN profile so they can name themselves on first
-- sign-in (so an admin can tell who an email address belongs to). The WITH
-- CHECK keeps the row's role at 'learner', so no one can self-promote to admin
-- this way. An admin's own edits still pass through the admin policy above
-- (policies are OR-ed), so admins are not limited by this rule.
drop policy if exists "update own profile not role" on public.profiles;
create policy "update own profile not role"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = 'learner');

-- New sign-ups get a profile automatically.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for users who already exist (invited before this migration).
insert into public.profiles (id, email, full_name)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name')
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. enrollments: which courses an admin assigned to a user
--    course_id matches a course id in data/catalog.json (e.g. 'smartherd', 'sql').
-- ---------------------------------------------------------------------------
create table if not exists public.enrollments (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  course_id   text not null,
  assigned_by uuid references auth.users (id),
  assigned_at timestamptz not null default now(),
  unique (user_id, course_id)
);

create index if not exists enrollments_user_idx on public.enrollments (user_id);

alter table public.enrollments enable row level security;

-- A learner sees their own assignments; an admin sees all.
drop policy if exists "read own or admin all enrollments" on public.enrollments;
create policy "read own or admin all enrollments"
  on public.enrollments for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Only an admin may assign or unassign courses.
drop policy if exists "admin assigns" on public.enrollments;
create policy "admin assigns"
  on public.enrollments for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "admin unassigns" on public.enrollments;
create policy "admin unassigns"
  on public.enrollments for delete
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- 3. submissions: attribute each submission to the signed-in learner
-- ---------------------------------------------------------------------------
alter table public.submissions
  add column if not exists user_id uuid references auth.users (id) default auth.uid();

create index if not exists submissions_user_course_idx
  on public.submissions (user_id, course);

-- The old rule let the anonymous key INSERT. Now every visitor is signed in,
-- so submissions are made as the authenticated user and tied to them.
drop policy if exists "anon can submit" on public.submissions;

alter table public.submissions enable row level security;

-- A signed-in user may submit, and the row is stamped with their id.
drop policy if exists "user submits own" on public.submissions;
create policy "user submits own"
  on public.submissions for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and length(course) between 1 and 64
    and length(lesson) between 1 and 16
    and length(coalesce(learner, '')) <= 120
  );

-- A learner reads back ONLY their own submissions; an admin reads everyone's.
drop policy if exists "read own or admin all submissions" on public.submissions;
create policy "read own or admin all submissions"
  on public.submissions for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
-- 4. Table privileges for the signed-in (authenticated) role.
--    RLS decides WHICH ROWS a request may touch; these GRANTs decide whether
--    the role may touch the table AT ALL. You need BOTH. Supabase does not
--    auto-grant freshly created tables, so without these an insert fails with
--    "42501 permission denied" even when the policy is correct.
-- ---------------------------------------------------------------------------
grant insert, select         on public.submissions to authenticated;
grant select, insert, update on public.profiles    to authenticated;
grant select, insert, delete on public.enrollments to authenticated;

commit;

-- ---------------------------------------------------------------------------
-- 5. Make yourself the super admin (run separately, filling in your email).
--    Kept out of the committed migration so no email is checked into the repo.
-- ---------------------------------------------------------------------------
--   update public.profiles set role = 'admin' where email = 'you@example.com';
