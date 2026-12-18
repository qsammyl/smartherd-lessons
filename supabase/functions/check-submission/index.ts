// Edge Function: marks what it can in the caller's newest submission.
// Called by assets/submit.js right after a submission is saved.
//   POST { course, lesson } with the learner's sign-in token.
// Reads the private key from answer_keys, writes the result to checks, and
// writes the full review itself when nothing is left for a person to read.
// If anything goes wrong the submission simply waits for the normal review.
import { createClient } from "npm:@supabase/supabase-js@2";
import initSqlJs from "npm:sql.js@1.13.0/dist/sql-asm.js";
import { checkAnswers } from "./check.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

function secretKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (keys.default) return keys.default;
  } catch { /* fall through to the older key */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "POST only" });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, secretKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // The gateway check is off (it can't read the new API keys), so the
    // sign-in is verified here. Everything below is limited to this user.
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: who } = token ? await db.auth.getUser(token) : { data: { user: null } };
    if (!who?.user) return reply(401, { error: "Sign in first" });

    const body = await req.json().catch(() => ({}));
    const course = String(body.course ?? ""), lesson = String(body.lesson ?? "");
    if (!course || !lesson) return reply(400, { error: "course and lesson are needed" });

    const { data: key, error: keyErr } = await db.from("answer_keys")
      .select("questions").eq("course", course).eq("lesson", lesson).maybeSingle();
    if (keyErr) throw keyErr;
    if (!key) return reply(200, { checked: false, reason: "no key" });

    const { data: subs, error: subErr } = await db.from("submissions")
      .select("id,payload,reviews(status,feedback)")
      .eq("user_id", who.user.id).eq("course", course).eq("lesson", lesson)
      .order("created_at", { ascending: false }).limit(50);
    if (subErr) throw subErr;
    // deno-lint-ignore no-explicit-any
    const rows = (subs ?? []).map((s: any) => ({ ...s, review: Array.isArray(s.reviews) ? s.reviews[0] : s.reviews }));
    const newest = rows[0];
    if (!newest) return reply(404, { error: "No submission found" });
    if (rows.some((r) => r.review?.status === "passed") || newest.review) {
      return reply(200, { checked: false, reason: "already reviewed" });
    }

    const reviewed = rows.filter((r) => r.review);
    const SQL = await initSqlJs();
    const out = checkAnswers(SQL, key.questions, newest.payload?.answers ?? {}, {
      tries: reviewed.length + 1,
      last: reviewed[0]?.review.feedback ?? [],
      lastAnswers: reviewed[0]?.payload?.answers ?? {},
    });
    if (!out) return reply(200, { checked: false, reason: "form doesn't match the key" });

    const { error: saveErr } = await db.from("checks").upsert({
      submission_id: newest.id, feedback: out.feedback, pending: out.pending, checked_at: new Date().toISOString(),
    });
    if (saveErr) throw saveErr;

    if (!out.pending) {
      const { error } = await db.from("reviews").insert({
        submission_id: newest.id,
        status: out.passed ? "passed" : "needs_corrections",
        score: out.score,
        max_score: out.max,
        summary: out.passed ? "Nicely done. That's a pass." : "You're getting there.",
        feedback: out.feedback,
      });
      if (error && error.code !== "23505") throw error; // 23505: already reviewed
    }
    return reply(200, { checked: true, pending: out.pending });
  } catch (e) {
    console.error("check-submission failed:", (e as Error)?.message ?? e);
    return reply(500, { error: "Couldn't check it just now" });
  }
});
