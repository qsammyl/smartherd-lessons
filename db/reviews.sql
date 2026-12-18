-- CODECRAFT: reviews (scores and corrections) for submissions.
-- Run after db/progress-admin.sql. Safe to re-run.
--
-- One row per reviewed submission. A retry is a new submission, so the number
-- of reviews a learner has for a lesson is the number of tries.
-- Nothing on the website can write here: reviews are saved by the scheduled
-- review task (or the Supabase dashboard), which doesn't go through RLS.

begin;

create table if not exists public.reviews (
  id            uuid primary key default gen_random_uuid(),
  submission_id uuid not null unique references public.submissions (id) on delete cascade,
  status        text not null check (status in ('needs_corrections', 'passed')),
  score         numeric not null check (score >= 0),
  max_score     numeric not null check (max_score > 0),
  summary       text not null default '',
  -- [{ "q": "<the question, exactly as in submissions.payload.answers>",
  --    "result": "right" | "partly" | "wrong", "note": "<feedback>" }, ...]
  feedback      jsonb not null default '[]'::jsonb check (jsonb_typeof(feedback) = 'array'),
  reviewed_at   timestamptz not null default now(),
  check (score <= max_score)
);

alter table public.reviews enable row level security;

drop policy if exists "read own or admin all reviews" on public.reviews;
create policy "read own or admin all reviews"
  on public.reviews for select
  to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.submissions s
      where s.id = submission_id and s.user_id = auth.uid()
    )
  );

revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to authenticated;

commit;

-- Let the website's API notice the new table straight away.
notify pgrst, 'reload schema';
