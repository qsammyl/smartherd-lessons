// Marks the answers a computer can mark: multiple choice and SQL queries.
// Pure logic, no network, so it can be tested on its own.
//
// Question shapes in answer_keys.questions (q = the label on the page, exactly):
//   { q, type: "choice",  answer: "<the option's full text>", hint, why }
//   { type: "setup", setups: ["CREATE ...; INSERT ...", "<same table, other rows>"] }
//        one entry, shared by every query below (a query can carry its own setups)
//   { q, type: "query",   answer: "SELECT ...", headers: bool, ordered: bool, hint }
//   { q, type: "tsql",    as "query", for SQL Server courses. SQLite stands in for it, so
//                         this can only say "right". Anything else is left for review.
//                         Start the setup with ATTACH ':memory:' AS dbo; to have dbo.Table.
//   { q, type: "script",  as "query", plus probe: "SELECT ..." run afterwards to
//                         compare what the statements did (INSERT, CREATE TABLE...) }
//   { q, type: "written", points: ["..."], answer: "model answer" }  <- left for review
//
// Queries are judged on their result, never on their wording. The second setup
// catches queries that only happen to work on the rows the learner can see.

const MAX_SQL = 5000;
const MAX_ROWS = 2000;

// Works in SQLite but not in SQL Server, so never an automatic "right" there.
const SQLITE_ONLY = /\blimit\b|\bifnull\b|\bglob\b|\bregexp\b|\|\||==|`|"/i;

const squash = (s) => String(s ?? "").trim().replace(/\s+/g, " ");
const headerKey = (s) => String(s).toLowerCase().replace(/\s+/g, "");
const cell = (v) => (typeof v === "number" ? String(Math.round(v * 1e6) / 1e6) : v === null ? "\u0000null" : "s:" + v);

function readFirst(db, sql) {
  const st = db.prepare(sql); // only the first statement; pasted results after it are ignored
  try {
    const cols = st.getColumnNames(), rows = [];
    while (st.step()) {
      rows.push(st.get().map(cell).join("\u0001"));
      if (rows.length > MAX_ROWS) throw new Error("that returned far too many rows");
    }
    return { cols, rows };
  } finally {
    st.free();
  }
}

function runOn(SQL, setup, item, sql) {
  const db = new SQL.Database();
  try {
    db.exec(setup);
    if (item.type === "script") {
      db.exec(sql);
      return readFirst(db, item.probe);
    }
    return readFirst(db, sql);
  } finally {
    db.close();
  }
}

function compare(want, got, item) {
  if (want.cols.length !== got.cols.length) return "cols";
  const a = want.rows.slice(), b = got.rows.slice();
  const sameOrder = a.length === b.length && a.every((r, i) => r === b[i]);
  a.sort(); b.sort();
  if (a.length !== b.length || !a.every((r, i) => r === b[i])) return "rows";
  if (item.ordered && !sameOrder) return "order";
  if (item.headers && !want.cols.every((c, i) => headerKey(c) === headerKey(got.cols[i]))) return "headers";
  return "same";
}

const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");

function checkQuery(SQL, item, answer) {
  if (answer.length > MAX_SQL) return { result: "wrong", note: "That's much longer than this needs. Paste just the query." };
  const setups = item.setups;
  for (let i = 0; i < setups.length; i++) {
    const want = runOn(SQL, setups[i], item, item.answer); // a broken key throws: left for review
    let got;
    try {
      got = runOn(SQL, setups[i], item, answer);
    } catch (e) {
      return { result: "wrong", note: "It didn't run. SQLite said: " + squash(e.message || e).slice(0, 160) + "." };
    }
    const c = compare(want, got, item);
    if (c === "same") continue;
    if (i > 0) return { result: "partly", note: "It gives the right answer for the rows you can see, but not if the data changes. Describe what you're looking for instead of picking out particular rows." };
    if (c === "cols") return { result: "wrong", note: "It ran, but it returned " + plural(got.cols.length, "column") + ". This one needs " + want.cols.length + "." };
    if (c === "rows") {
      return { result: "wrong", note: got.rows.length === want.rows.length
        ? "It ran and returned the right number of rows, but not the right values."
        : "It ran, but it returned " + plural(got.rows.length, "row") + ". This one should return " + want.rows.length + "." };
    }
    if (c === "order") return { result: "partly", note: "The right rows, but in the wrong order." };
    return { result: "partly", note: "The data is right. Check the column headings: they don't match what was asked for." };
  }
  return { result: "right", note: "It runs and returns exactly the right result." };
}

// tries: which try this is (1 = first). last: the previous review's feedback.
// lastAnswers: the answers that review was about.
// Returns null when the submission doesn't match the key (an older form).
export function checkAnswers(SQL, key, answers, { tries = 1, last = [], lastAnswers = {} } = {}) {
  const shared = key.find((x) => x.type === "setup");
  const questions = key.filter((x) => x.type !== "setup").map((x) => ({ ...x, setups: x.setups || shared?.setups }));
  if (!questions.length || !questions.every((x) => Object.hasOwn(answers, x.q))) return null;
  const before = new Map((last || []).map((f) => [f.q, f]));
  const feedback = [];
  let pending = 0;

  for (const item of questions) {
    const answer = String(answers[item.q] ?? "").trim();
    const prev = before.get(item.q);
    // Already right and not changed since: keep the mark, so a retry only
    // needs the rest looked at.
    if (prev && prev.result === "right" && squash(lastAnswers[item.q]) === squash(answer)) {
      feedback.push({ q: item.q, result: "right", note: prev.note || "" });
      continue;
    }
    if (!answer) {
      feedback.push({ q: item.q, result: "wrong", note: "This one's blank." });
      continue;
    }
    if (item.type === "choice") {
      const ok = squash(answer) === squash(item.answer);
      feedback.push(ok ? { q: item.q, result: "right", note: item.why || "" } : { q: item.q, result: "wrong", note: "Not this one." });
    } else if (item.type === "tsql") {
      let ok = false;
      try {
        ok = !SQLITE_ONLY.test(answer) && checkQuery(SQL, item, answer).result === "right";
      } catch { /* left for review */ }
      if (ok) feedback.push({ q: item.q, result: "right", note: "It returns exactly the right result." });
      else pending++;
    } else if (item.type === "query" || item.type === "script") {
      feedback.push({ q: item.q, ...checkQuery(SQL, item, answer) });
    } else {
      pending++;
    }
  }

  const score = feedback.reduce((n, f) => n + (f.result === "right" ? 2 : f.result === "partly" ? 1 : 0), 0);
  const max = questions.length * 2;
  const passed = !pending && score / max >= 0.7;
  const reveal = passed || tries >= 3;
  for (const f of feedback) {
    if (f.result === "right") continue;
    const item = questions.find((x) => x.q === f.q);
    if (reveal && item.type !== "written") f.note += " The answer: " + item.answer + (/[.;?!]$/.test(item.answer) ? "" : ".") + (item.why ? " " + item.why : "");
    else if (item.hint) f.note += " Hint: " + item.hint;
  }
  return { feedback, pending, score, max, passed };
}
