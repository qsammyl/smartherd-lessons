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

## Accounts & sign-in (invite-only)

`login.html` is the sign-in page. It uses Supabase Auth (loaded from a CDN, no build step) with the same `url` + `anonKey` from `assets/supabase-config.js`. Joining is **invite-only**: there is no public sign-up form. People get in only when the owner invites them, and the login page also handles the "set your password" step from an invite or password-reset email.

Until the anon key is set (see above), the login page shows a friendly "sign-in isn't switched on yet" message.

To turn sign-in on, in the Supabase project:

1. **Authentication → Providers → Email:** make sure Email is enabled.
2. **Authentication → Sign In / Providers (or Settings):** turn **off** "Allow new users to sign up". This is what makes it invite-only — no one can self-register; accounts exist only when you create them.
3. **Authentication → URL Configuration:** set **Site URL** to your login page, `https://smartherd-lessons.vercel.app/login.html`, and add that plus `http://localhost:PORT/login.html` to **Redirect URLs**. Invite and password-reset links land there.
4. **Invite a member:** Authentication → Users → **Invite user** (by email). They get an email, click it, land on `login.html`, choose a password, and they're in. After that they sign in with email + password.

The anon key only lets the browser attempt sign-in; it cannot create or read accounts. All account management stays in the Supabase dashboard.
