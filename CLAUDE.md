# CODECRAFT: how the site and lessons are written

This repo is Sam's **CODECRAFT** learning hub, live at https://smartherd-lessons.vercel.app (Vercel project in his Phenix account). Vercel redeploys it on every push to `main`. There is no build step: plain HTML, one shared stylesheet, and JSON data files.

## The hub holds several courses

The site is a learning hub for more than one course, grouped by subject:

- **Internet of Things (IoT)** → **SmartHerd** (the original 52-week electronics-to-robotics course).
- **Databases** → **SQL** (a 12-week beginner course, SQLite in the browser) and **SQL Server & Systems Programming** (a 120-day daily course plus an optional 30-day advanced track, under `sql/`). These are two separate courses with separate data files. Don't merge them or delete one in favour of the other.

`index.html` is the one **central dashboard**. It reads `data/catalog.json` (the subject → course hierarchy) and shows the courses as a grid of cards, each with a progress bar. There are **no per-course dashboards**: clicking a course card opens that course's **curriculum page** (the `lessons.html`-style expandable path), which is the course's home. To add a course, add it under a category in `data/catalog.json` and give it three things: a curriculum page, a `lessons.json` and a `syllabus.json`. Keep each course's data files flat in `data/` (so `vercel.json`'s `/data/*` no-store rule covers them).

## Who the learner is

Sam works in hospital IT in Accra, Ghana. He's strong on servers, networking, Linux and Python scripting, and is building a cybersecurity career. He has little to no electronics knowledge. He asked for lessons that start from scratch, with **nothing based on assumption**: what every part is, what every label on a board means, and exactly how and why each connection is made. He learns best from **vivid drawings, images and video** (YouTube links are welcome).

## Files

- `index.html`: the **central dashboard**. Reads `data/catalog.json`, shows the courses as a grid of cards with progress bars. Each card links to that course's curriculum page. Don't hand-edit course data into it.
- `data/catalog.json`: the subject → course hierarchy that drives the dashboard.
- **SmartHerd course:** `lessons.html` is its home and curriculum (the 52-week expandable path), reading `data/lessons.json` + `data/syllabus.json`. `data/lessons.json`: `current` (the newest published page) and `entries` (one per published page, oldest first); never delete entries. `data/syllabus.json`: the 52-week plan, each week = one lesson with 3 sessions (S1 Learn, S2 Build, S3 Submit).
- **SQL course:** `sql-lessons.html` is its home and curriculum (12-week path), reading `data/sql-lessons.json` + `data/sql-syllabus.json`. Same JSON shapes as SmartHerd's. It's a group course for Sam's junior colleagues; see "The 12-week SQL course" below.
- **SQL Server course:** everything is under `sql/`, with `data/sqlserver-lessons.json` and `data/sqlserver-syllabus.json`. See "SQL Server & Systems Programming course" below.
- `lessons/`: one page per session. SmartHerd pages are `wNN-sN.html` (for example `w02-s1.html`); `lesson-01.html` holds all of Week 1. SQL pages are `sql-lesson-NN.html`. Never delete or rewrite a past page, except to fix a factual error.
- `assets/style.css`: shared styles. Use its classes; don't add per-page CSS.
- `assets/submit.js` + `assets/supabase-config.js`: the submission boxes (see below).
- `supabase/functions/check-submission/`: instant marking for all three courses (see "Instant marking" in the 12-week SQL course section).
- `assets/results.js`: scores, corrections and tries (see "Progress, roles and the admin console"). Load it after `auth-guard.js` and before `submit.js`.
- `login.html` + `assets/auth-guard.js`: invite-only sign-in and client-side route protection (see below).
- `progress.html`: a learner's own "My progress" page. `admin.html`: the super-admin console (users, course assignments, everyone's progress). `db/progress-admin.sql`: the schema for both (see "Progress, roles and the admin console").

**Three scheduled tasks publish here.** Each course has its own section below. The SmartHerd one reviews submissions, appends to `data/lessons.json` and adds a `lessons/wNN-sN.html` page. New SmartHerd pages must link back to `../lessons.html` (the SmartHerd curriculum), not `../index.html` (which is now the hub).

## Page structure (copy lesson-01.html)

Each page uses the same `<head>`, header, `<main class="wrap">` and footer as `lessons/lesson-01.html`, with `../assets/style.css`. Then:

1. `<p class="meta">Lesson N &middot; Week N &middot; Session S &middot; Published <date></p>`, an `<h1>`, and a `.lead` paragraph saying what Sam can do by the end.
2. A time estimate, what's needed, and a `.toc` box when there are 3+ sections.
3. Teaching sections (`<h2>`), each in this order: **drawing first**, then a short plain explanation, then a video.
4. Session 2 pages: numbered, click-by-click steps with exact pin names, plus a numbered wiring map drawing.
5. Session 3 pages: what to submit (link or code, own-words questions, practice problems) and how it will be checked, plus a submission box (see below).
6. A word list for new terms, a Sources list, and a link back to the course's curriculum page (`../lessons.html` for SmartHerd, `../sql-lessons.html` for SQL).

### Drawings

- Inline `<svg viewBox="0 0 760 H">` inside `<figure>` with a `<figcaption>`. The title is the first `<text>`, stating the point, not the topic.
- Colours only through CSS variables in `style` attributes so light and dark mode both work: `style="fill:var(--ink)"`, `var(--quiet)`, `var(--edge)`, `var(--tint)`, `var(--muted)`, `var(--accent)`, `var(--red)`, `var(--warn)`, `var(--good)`, `var(--tan)`. Literal colours are OK only for real-world colours such as resistor bands.
- Text at least 11.5 px in a 760-wide frame. Label every leg, pin and wire. Keep labels clear of lines and each other.
- At least one drawing per teaching section. Hardware sessions need a wiring map that names every pin exactly as printed.

### Videos

Embed with the `.video` block from lesson-01.html: `https://www.youtube-nocookie.com/embed/<id>`, plus a one-line note and an "Open on YouTube" link. Only use a video you found in a search result in this run, with a title matching the topic. Never invent a video ID.

### Submission boxes

Every Session 3 ends with an interactive submission box so the learner can send work from the page itself. Copy the `<section class="submit-box">` from `lessons/sql-lesson-01.html` or `lessons/lesson-01.html` and include both scripts at the end of the page, in this order: `../assets/supabase-config.js` then `../assets/submit.js` (after `lesson.js`).

- Set `data-course` (the course id from `catalog.json`, e.g. `smartherd` or `sql`), `data-lesson` (the week number), and `data-title` on the section.
- Each field is a `.sb-field` with a `<label>` (put extra guidance in a `<span class="hint">`) wrapping an `input` or `textarea` that carries a `data-key`. A field with `data-key="name"` is treated as the learner's name; every other key is stored as an answer.
- Optional: `required` on a field blocks sending until it's filled; `class="code"` on a textarea marks a SQL answer; checkboxes with a `data-key` work; `<fieldset><legend>` groups fields.
- Keep the two buttons (`data-sb-submit`, `data-sb-copy`), the `data-sb-status` span, and the `data-sb-saved` line.

How it behaves (`assets/submit.js`, framework-free, progressive): typing auto-saves a draft in the browser; "Submit for review" POSTs to Supabase when a key is configured; "Copy my answers" copies a tidy text block. Submissions go to a Supabase project set in `assets/supabase-config.js` (`url`, `anonKey`, `table`). The anon key is safe to ship; server-side Row Level Security (insert-only for `anon`) is what protects the data. Until a real `anonKey` is pasted in, boxes still save locally and offer the copy button, so the site works either way. The `submissions` table and its RLS policy are documented in `README.md`.

### Sign-in and protected pages

Every page except `login.html` is a protected page. A protected page must:
1. Put this in `<head>` (before the stylesheet) so it doesn't flash before the auth check: `<script>document.documentElement.classList.add('auth-pending');setTimeout(function(){document.documentElement.classList.remove('auth-pending');},6000);</script>`
2. Load `assets/supabase-config.js` then `assets/auth-guard.js` (both already needed for submissions on lesson pages). Use `../assets/...` on lesson pages.
3. Offer a sign-out: a link/button with the `data-signout` attribute (the guard wires it). App pages use the sidebar; lesson pages use the header nav.

`assets/auth-guard.js` redirects to `/login.html` when there is no Supabase session, so new lesson pages are protected automatically once they include it. Gating is a no-op until the anon key is set (see README). This is soft, client-side gating — the static files are still publicly fetchable; note that if truly private content is ever needed. A new SmartHerd lesson page (including auto-generated ones) should copy these three things from `lessons/lesson-01.html`.

`auth-guard.js` also sets up the shared sign-in state every other script uses, so pages don't each make their own client:

- `window.HUB` = `{ configured, client, session, user, profile, role, name }` and `window.HUB_READY`, a Promise that resolves to `window.HUB` after the auth and role check. Page scripts should do `window.HUB_READY.then(function (HUB) { ... })` and reuse `HUB.client` (a supabase-js client) rather than importing supabase-js again.
- `submit.js` sends each submission as the signed-in user (it reads `HUB.session.access_token`), so the row is stamped with `user_id = auth.uid()`. That attribution is what the dashboard, `progress.html` and `admin.html` read back as progress. Don't revert it to the anon key.

### Progress, roles and the admin console

- **Progress is derived from submissions** (chosen model): a week is "done" once the learner has submitted it. There is no mark-complete button and no progress table. Don't add one; compute from distinct `(course, lesson)` rows in `submissions` for the user.
- **Scores, corrections and tries** live in the `reviews` table (`db/reviews.sql`), one row per reviewed submission: `status` (`passed` or `needs_corrections`), `score`, `max_score`, `summary`, and `feedback` (a list of `{q, result, note}`, where `q` is the question exactly as it appears in `payload.answers` and `result` is `right`, `partly` or `wrong`). A retry is a new submission, so tries = number of reviews. Learners read only their own; nothing on the website can write to it. `assets/results.js` (`window.HUB_RESULTS`) does all the working out; use it rather than re-deriving status in a page. Only courses with `"reviews": true` in `catalog.json` are marked this way (currently all three). Pages fall back to "submitted" if the table isn't there.
- **Roles** live in the `profiles` table: `learner` or `admin`. There is one super admin (Sam). An admin gets `<html class="is-admin">`, which reveals `.admin-only` sidebar links; a page with `<body data-admin>` (only `admin.html`) is bounced for non-admins.
- **Assignments** live in `enrollments` (`user_id`, `course_id` matching a `catalog.json` course id). Learners see only assigned courses on the dashboard and `progress.html`; the admin assigns them in `admin.html`.
- The schema + RLS is `db/progress-admin.sql`, applied once in Supabase (see README). All of this degrades gracefully before the migration: queries that error are caught, the dashboard falls back to showing all courses, and the admin console shows a "not set up yet" message. Keep that fallback when editing these pages.
- Keep `admin.html`/`progress.html` on the shared sidebar markup and the design-system classes in `style.css` (`.prog-row`, `.adm-*`, `.wk`, `.admin-only`). Don't add per-page CSS.

### Accuracy rules

- Check facts against official docs (Espressif, Arduino, Wokwi docs, library READMEs, vendor datasheets) found in this run, and list them under Sources.
- Wokwi's default ESP32 board is the **ESP32-DevKitC V4** (`board-esp32-devkit-c-v4`). Its pins: left side top to bottom 3V3, EN, VP, VN, 34, 35, 32, 33, 25, 26, 27, 14, 12, GND, 13, D2, D3, CMD, 5V; right side GND, 23, 22, TX, RX, 21, GND, 19, 18, 5, 17, 16, 4, 0, 2, 15, D1, D0, CLK. On this board D0 to D3, CMD and CLK are flash pins: never use them. GPIO 2 is the pin printed "2".
- Wokwi doesn't simulate current, so a missing resistor still "works" there. Always say so when it matters.
- When something can't be verified, say so on the page instead of guessing.

## SmartHerd submissions and reviews

Session 3 is sent through the form on the page, never in chat. Copy the `<h2 id="s3">` section from `lessons/lesson-01.html`.

- **One box per question**, and the questions appear only in the form. Group them with `<fieldset><legend>`. The name box is empty (`submit.js` fills it from the sign-in), and the form doesn't address the learner as Sam, because other people can take this course.
- Load `../assets/results.js` between `auth-guard.js` and `submit.js`, or scores and notes won't show.
- Mix: proof that the build works, 3 to 7 multiple-choice quick checks (a `<select>`, options in full text), own-words questions, 3 to 5 practice problems, and one change the learner makes without instructions.
- **Proof has to be readable by the reviewer.** A Wokwi link only shows a reviewer the code, not the circuit, so always ask for the `diagram.json` text too. Ask for pasted code, logs or output in the same way.
- Quick checks are marked instantly from the private key in `answer_keys` (`course = 'smartherd'`, `lesson` = the week number). The instant marking and answer key rules in the 12-week SQL course section apply here too: labels match exactly, and no key or answers in this repo.
- Marking: 2 points a question (right 2, partly 1, wrong 0). 70% is a pass, as long as the build works and the learner's own change is explained. Tries are unlimited. Notes give a hint on the first two tries; the full answer comes with a pass or from the third try.
- The course moves at Sam's pace: the next week is published after Sam passes.
- **Learners only ever see their own progress; only the admin sees everyone's, in `admin.html`.** `lessons.html` works out each person's weeks from their own submissions and reviews. In `data/lessons.json` every `status` is "Open", and `current` is only the newest published page. Never put anyone's progress there, Sam's included, because the file is public.

## The 12-week SQL course

This one is for Sam's **junior colleagues**, not for Sam. Several people take it at once, so nothing in it can depend on one person's progress.

- Write for a complete beginner. Don't assume Linux, Python or hospital knowledge, and don't address the reader as Sam. Leave the name box empty (`submit.js` fills it from the sign-in).
- All practice uses SQLite in the browser and made-up data. Never hospital data.
- One page per week, `lessons/sql-lesson-NN.html`, holding all three sessions (copy `lessons/sql-lesson-02.html`). **Submitting a lesson opens the next one for that learner**, straight away: no dates, and no waiting for a score. `sql-lessons.html` works this out per person from their submissions (admins see everything open). Lessons are written ahead of the fastest learner, and `total` in `data/sql-lessons.json` is the number planned.
- In `data/sql-lessons.json`, every entry's `status` is "Open". There is no shared "Passed": `sql-lessons.html` shows each learner their own submitted weeks.
- Submissions go to Supabase only (`course = 'sql'`), never to GitHub issues.
- **This repo is public.** Never put a learner's name, email, answers, score or feedback in it, including commit messages. Reviews are saved to the `reviews` table in Supabase, where only that learner and Sam can read them.
- **Instant marking.** After saving a submission, `submit.js` calls the `check-submission` Edge Function (`supabase/functions/check-submission/`). It marks multiple choice and queries against a private key, running queries in a throwaway in-memory SQLite, never on the hub's database. The result goes in `checks`. If only written answers are left, they wait for the review task; if nothing is left, the function writes the review itself. Answers already marked right and not changed keep their mark on a retry. The repo copy is the source: redeploy after changing it.
- **Answer keys** live only in `answer_keys` in Supabase (`db/answer-keys.sql`), which nobody can read from the website. **Never put a key, or the answers to a lesson's questions, in this repo.** The question shapes are at the top of `check.js`. Each `q` must equal the field's label exactly (without the hint), or nothing gets checked. Always give two setups with different rows.
- Every lesson: 2 to 4 multiple-choice questions (a `<select>`, options in full text), 4 to 6 queries with one box each (`class="code"`), and at most 2 written questions. The section carries `data-lessons="../data/sql-lessons.json"` so it can link to the next lesson.
- Marking: each answer box is worth 2 (right 2, partly 1, wrong 0). 70% is a pass. Tries are unlimited. Notes give a hint on the first two tries; the full answer comes with a pass or from the third try.
- Commit message: `Add SQL course Lesson N: <title>`.

## SQL Server & Systems Programming course

Sam's 120-day SQL Server, ASP.NET and systems programming programme (plus an optional advanced track, Days 121 to 150). The full plan is the Claude doc "SQL Server and ASP.NET Systems Programmer: 120-Day Programme" (https://claude.ai/artifact/RXgAnXHkHk6Ciidc5PdFGn). Its course id in `catalog.json` is `sqlserver`, and it counts in days (`"unit": "day"`, with `totalWeeks` holding the number of days).

### Files

- `sql/index.html`: course home and curriculum. Reads the two data files. Don't hand-edit the day list.
- `data/sqlserver-lessons.json`: `current` (day, title, status, next, blocked_since) and `entries` (one per published day, oldest first). Every entry's `status` is "Open"; results are not kept here. `sql/index.html` reads them from the `reviews` table. Never delete entries. Don't confuse it with `data/sql-lessons.json`, which is the 12-week course.
- `data/sqlserver-syllabus.json`: all 150 days grouped by module, copied from the handbook. Doesn't change when a day is published.
- `sql/day-NN.html`: one page per day, at least two digits (`day-01.html`, `day-120.html`). Never rewrite a past day except to fix a factual error.

### Day page structure (copy sql/day-01.html)

Same `<head>` (favicon, `auth-pending` snippet, stylesheet), header and closing scripts as `sql/day-01.html`: it's a protected page like every other. Then: meta line (Day N of 120, module, published date), `<h1>`, `.lead`, time and needs, a `.toc`, teaching sections that each open with a drawing, the T-SQL syntax with expected output, common mistakes as a table, the module's security lens in a `.callout`, a mini app, exercises and a video, the answer form, a revision summary, the next day, a word list and Sources. Follow the drawing, video and writing-style rules in this file.

### The answer form

Copy the `<h2 id="submit">` section from `sql/day-01.html`: the privacy note, then a `<section class="submit-box">` with `data-course="sqlserver"`, `data-lesson="<day number>"` and `data-title` (leave out `data-old-draft`, which is only for Day 1). Inside, a Quiz `<fieldset>` (every field `required`), then Exercises and Daily assignment, which aren't scored. Every field has a `<label for>`, an `id` and a `data-key`. Load `results.js` before `submit.js`.

The quiz has 6 to 10 questions: 3 to 5 multiple choice (a `<select>`, options in full text), query questions (`class="code"`), and at most 3 written ones. Each day needs a key in `answer_keys` (`course = 'sqlserver'`, `lesson` = the day number) covering the quiz only. Query questions use type `tsql`: SQLite stands in for SQL Server, so the checker only ever says "right", and leaves anything else for the review task. The instant marking, answer key and marking rules in the 12-week SQL course section apply here too.

### Rules for this course

- All practice uses Sam's own lab and public or synthetic data (HarbourPointDB, Stack Overflow, generated telco records, Synthea, Contoso, PaySim, HammerDB). Never his workplace database, not even read-only. Workplace discovery is browser-only, as a normal user.
- Submissions, checks and reviews are in Supabase, like the 12-week course. Never put Sam's answers, scores or feedback in this repo, which is public. Publish the next day only once the current day has a `passed` review.
- Commit message: `Add SQL Day N: <title>`.

## Writing style

Like a real person explaining to a smart friend over coffee: clear, direct, warm, plain words. Short sentences. No buzzwords, no corporate jargon, **no em dashes**. Explain every new word the first time it appears.

## Commits

One commit per published session, message `Add Week N Session S: <title>`, with the session's attribution trailer lines.
