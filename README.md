# CODECRAFT

Live site: https://smartherd-lessons.vercel.app

CODECRAFT is a static learning hub that holds several courses, grouped by subject. No build step: plain HTML, one shared stylesheet (`assets/style.css`), and JSON data files. Vercel redeploys on every push to `main`.

## Structure

- `index.html` — the central dashboard. Reads `data/catalog.json` (subject → course hierarchy) and shows the courses as a grid of cards with progress bars. Each card opens that course's curriculum page.
- **Internet of Things → SmartHerd:** `lessons.html` (the 52-week curriculum and course home), `data/lessons.json`, `data/syllabus.json`. Lesson pages live in `lessons/` (`lesson-01.html`, then `wNN-sN.html`).
- **Databases → SQL:** `sql-lessons.html` (12-week curriculum and course home), `data/sql-lessons.json`, `data/sql-syllabus.json`. Lesson pages are `lessons/sql-lesson-NN.html`.
- Lesson pages are never deleted, so the site is a running record. A daily scheduled task adds the next SmartHerd session and pushes here.

See `CLAUDE.md` for how lessons and submission boxes are written.

## Submission boxes (Supabase)

Each lesson's Session 3 has an interactive submission box. Learners' work is saved to a Supabase project. The connection lives in `assets/supabase-config.js`.

**Until the setup below is done, boxes still work:** they save a draft in the browser and offer a "Copy my answers" button. To turn on saving to the database:

1. **Create the table.** In the Supabase project, open **SQL Editor** and run:

   ```sql
   create table if not exists public.submissions (
     id         uuid primary key default gen_random_uuid(),
     created_at timestamptz not null default now(),
     course     text not null,
     lesson     text not null,
     learner    text,
     payload    jsonb not null
   );

   alter table public.submissions enable row level security;

   -- The anon (publishable) key may only INSERT. It cannot read anyone's
   -- submissions back, which is what keeps the data private.
   create policy "anon can submit"
     on public.submissions
     for insert
     to anon
     with check (
       length(course) between 1 and 64
       and length(lesson) between 1 and 16
       and length(coalesce(learner,'')) <= 120
     );
   ```

   You read submissions from the Supabase **Table Editor** (or with the service role), not from the site.

2. **Add the key.** In Supabase, open **Project Settings → API**, copy the **anon / publishable** key, and paste it into `assets/supabase-config.js` in place of `PASTE_ANON_KEY_HERE`. Set `url` to the project's URL if it differs. Commit and push.

The anon key is designed to be public in a static site; Row Level Security (insert-only above) is the real protection.

## Accounts, sign-in and route protection (invite-only)

### How it fits together

- `login.html` is the sign-in page (Supabase Auth, loaded from a CDN, no build step, using the same `url` + `anonKey` from `assets/supabase-config.js`). There is **no public sign-up form** — joining is invite-only. The page also handles the "set your password" step from an invite or password-reset email.
- Every protected page (`index.html`, `lessons.html`, `sql-lessons.html`, and the lesson pages) loads `assets/auth-guard.js`. On load it checks for a signed-in Supabase session; if there is none, it **redirects to `/login.html`**. So a new/anonymous visitor who opens the site is sent to sign-in first and never sees the dashboard. Signed-in users are greeted by name and get a working **Sign out** control.
- A tiny `<script>` in each protected page's `<head>` hides the body (`auth-pending`) until the guard finishes, so there's no flash of the dashboard before a redirect. A 6-second failsafe reveals the page if the guard can't load, so you can never get stuck on a blank screen.
- **Gating is OFF until the anon key is set.** Until then the guard reveals pages normally, so the site keeps working while you finish setup. The moment a real key is in `supabase-config.js`, protection turns on automatically.

### ⚠️ What this protection is and isn't

This is **client-side ("soft") gating**. It hides the UI from people without an account, which is the right call for a members-only learning site. But because the site is static, the files behind it — the HTML, CSS, JS and the `data/*.json` lesson data — are still served by Vercel and can be fetched directly by anyone who knows a URL. The login wall is not a hard security boundary for the *content*.

If you later need the lessons themselves to be truly private, the content has to move behind the database: store lessons in Supabase tables with Row Level Security so only authenticated users can read them, and have the pages fetch that content with the user's token (or put the site behind an authenticated edge/middleware). That's a larger change; the current setup is the pragmatic first step and pairs with the invite-only account model.

### Turn it on (one-time Supabase setup)

1. **Enable email login.** Authentication → Providers (Sign In / Providers) → make sure **Email** is enabled.
2. **Make it invite-only.** In the same area, turn **off** "Allow new users to sign up". Now no one can self-register — accounts exist only when you create them.
3. **Point email links at the login page.** Authentication → URL Configuration → set **Site URL** to `https://smartherd-lessons.vercel.app/login.html`, and add both that and your local dev URL (e.g. `http://localhost:8000/login.html`) under **Redirect URLs**. Invite and password-reset links land on `login.html`, which runs the "set your password" flow.
4. **Add the publishable key.** Project Settings → API → copy the **anon / publishable** key into `assets/supabase-config.js` (replacing `PASTE_ANON_KEY_HERE`). This same key powers submissions, sign-in and the route guard. Commit and push.
5. **Invite yourself first.** Authentication → Users → **Invite user** → your email. Open the email, click the link, land on `login.html`, choose a password — you're in and can see the dashboard. Repeat **Invite user** for every learner you want to let in.

The anon key only lets the browser *attempt* sign-in and read your own session; it cannot create accounts or read other people's. All account management stays in the Supabase dashboard.

## Progress, course assignments and the admin console

Each learner has their own progress, an admin assigns courses to people, and one super admin can see everyone. This is real per-user data in Postgres, protected by Row Level Security, so one learner cannot read another's rows even by calling the API directly.

**How progress is counted:** a week counts as *done* once the learner submits it from that week's lesson page. There is no "mark complete" button and no separate progress table — progress is derived from the `submissions` table (distinct weeks submitted per course). For this to work, each submission is now sent as the signed-in user, so `submissions` gains a `user_id` column.

**The pages:**
- `progress.html` — the learner's own "My progress" page (bars + a grid of week chips per assigned course).
- `admin.html` — the super-admin console. It is gated: `<body data-admin>` makes `auth-guard.js` bounce anyone who isn't an admin. It lists users, lets you assign/unassign courses, and shows each user's progress. The sidebar "Admin console" link only appears for admins (`auth-guard.js` adds `<html class="is-admin">`, and `.admin-only` is hidden otherwise).
- `settings.html` — where a signed-in user changes their own **name** (written to `profiles.full_name`, the same field the name card and admin console use) and their **password** (via `supabase.auth.updateUser`). Linked from the sidebar "Settings" on every app page.
- The dashboard (`index.html`) now shows a learner only the courses assigned to them, with progress bars from their own submissions. An admin sees all courses.

**Data model** (`db/progress-admin.sql`): `profiles` (one row per user, `role` = learner | admin), `enrollments` (which courses a user is assigned), and the new `submissions.user_id`. An `is_admin()` function and RLS policies let a learner see only their own rows while an admin sees all. A trigger creates a profile for each new sign-up; the migration backfills existing users.

**Learners name themselves.** On the first sign-in (or any later one where the name is still blank), `auth-guard.js` shows a small "What should we call you?" card that saves the learner's name to `profiles.full_name`. That name, next to the email, is what the admin console lists, so you can tell who an address belongs to. The `"update own profile not role"` policy lets a user set their own name but keeps their role at `learner`, so no one can self-promote to admin. Existing deployments must re-run `db/progress-admin.sql` (safe to re-run) to add this policy; until then the card still appears but saving falls back to a "continue for now" link.

### Turn it on (one-time)

1. **Run the migration.** In the Supabase project, open **SQL Editor** and run the whole of [`db/progress-admin.sql`](db/progress-admin.sql). It is safe to re-run. (Run it *after* the `submissions` table above already exists.) It includes the table `GRANT`s the signed-in role needs; if you ever see a `42501 permission denied` on submit, it means those grants are missing — re-run the migration, or run `grant insert, select on public.submissions to authenticated;` (plus `select, insert, update on public.profiles` and `select, insert, delete on public.enrollments`).
2. **Make yourself the super admin.** In the SQL Editor run, with your own email:

   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```

   (This one line is kept out of the committed file so no email lives in the repo.)
3. **Assign courses.** Sign in, open **Admin console** in the sidebar, pick a learner, and click a course to assign it. Learners then see it on their dashboard and their progress fills in as they submit.

Until the migration is applied, the site degrades gracefully: the dashboard shows all courses to everyone (as before), progress reads as zero, and the admin console shows a "not set up yet" message instead of failing.

## SQL Server & Systems Programming course

A daily course in `sql/`, separate from the 12-week SQL course: 120 core days plus an optional 30-day advanced track. `sql/index.html` is its home and reads `data/sqlserver-lessons.json` (progress) and `data/sqlserver-syllabus.json` (the plan). Each day page ends with a form that saves to Supabase like every other course and also opens a pre-filled GitHub issue on this repo, which is where a daily scheduled task marks it and then publishes the next day. Issues on this repo are public, so no passwords or real data.

## Scores and corrections

`db/reviews.sql` adds the `reviews` table. Run it once in the Supabase SQL Editor, after `db/progress-admin.sql`. It holds each reviewed submission's score, status and per-question notes. Learners can read only their own and admins can read all, on **My progress**, in the **Admin console** and at the top of the lesson's submission box. The website can't write to it: the scheduled review task saves reviews. Until the table exists, the site just shows lessons as submitted.

## Instant marking

The `check-submission` Edge Function (`supabase/functions/check-submission/`) marks multiple-choice and query answers as soon as they're submitted. `db/answer-keys.sql` adds the two tables it uses: `answer_keys` (private, readable only by the function and the Supabase dashboard) and `checks` (the instant results, readable by that learner and admins). Run it once, after `db/reviews.sql`, then deploy the function with JWT verification off, because it checks the sign-in itself. Answer keys are never stored in this repo, because the repo is public.
