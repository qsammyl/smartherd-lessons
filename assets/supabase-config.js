/* CODECRAFT -> Supabase connection for submission boxes AND sign-in (login.html).
 *
 * The URL below points at the project created for this site.
 * The anon (publishable) key is SAFE to ship in a static site: it only lets
 * the browser INSERT into the `submissions` table (see the SQL in README).
 * Row Level Security on the server is what keeps the data private, not this key.
 *
 * To turn on saving-to-database:
 *   1. In the Supabase project, open SQL Editor and run the snippet in README.md
 *      (creates the `submissions` table and its insert-only security rule).
 *   2. Open Project Settings -> API, copy the "anon public" / publishable key,
 *      and paste it below in place of PASTE_ANON_KEY_HERE.
 *
 * Until the key is filled in, submission boxes still work: they save the
 * learner's work in the browser and offer a "Copy my submission" button.
 */
window.HUB_SUPABASE = {
  url: "https://uceghhgvoxqlubnjdcsi.supabase.co",
  anonKey: "sb_publishable_03ywA3lvhK6kGO8L60TQUQ_237y8HZz",
  table: "submissions"
};
