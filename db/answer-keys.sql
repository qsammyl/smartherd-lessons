-- CODECRAFT: private answer keys and instant checks.
-- Run once, after db/reviews.sql.
--
-- answer_keys: the key for each lesson. Nobody can read it from the website,
--   not even the admin: there is no policy and no grant for signed-in users.
--   Never commit a key to this repo, because the repo is public.
-- checks: what the check-submission Edge Function marked straight away. The
--   written answers still wait for a review (see db/reviews.sql).

create table public.answer_keys (
  course     text not null,
  lesson     text not null,
  questions  jsonb not null check (jsonb_typeof(questions) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (course, lesson)
);
alter table public.answer_keys enable row level security;

create table public.checks (
  submission_id uuid primary key references public.submissions (id) on delete cascade,
  feedback      jsonb not null default '[]'::jsonb check (jsonb_typeof(feedback) = 'array'),
  pending       int not null default 0 check (pending >= 0),
  checked_at    timestamptz not null default now()
);
alter table public.checks enable row level security;

create policy "read own or admin all checks"
  on public.checks for select
  to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.submissions s
      where s.id = submission_id and s.user_id = auth.uid()
    )
  );

revoke all on public.answer_keys, public.checks from anon, authenticated;
grant select on public.checks to authenticated;

-- The Edge Function's own access: only what it needs.
grant usage on schema public to service_role;
grant select on public.submissions, public.answer_keys to service_role;
grant select, insert on public.reviews to service_role;
grant select, insert, update on public.checks to service_role;

notify pgrst, 'reload schema';
