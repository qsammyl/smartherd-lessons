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
