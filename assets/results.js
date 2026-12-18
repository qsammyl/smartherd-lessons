/* CODECRAFT: scores, corrections and tries.
 *
 * Reads a learner's submissions together with their reviews (db/reviews.sql)
 * and works out where each lesson stands. Used by progress.html, admin.html,
 * sql-lessons.html and the submission boxes (submit.js).
 *
 * Rules:
 *   - The newest review gives the lesson's status and final score; the oldest
 *     gives the first score.
 *   - Tries = number of reviewed submissions. Sending an update before the
 *     last one was reviewed doesn't use up a try.
 *   - Once a lesson is passed it stays passed.
 *   - Before a person has reviewed the written answers, the instant check
 *     (the checks table, db/answer-keys.sql) says how the rest went.
 * If those tables aren't there yet, everything falls back to "submitted".
 */
(function () {
  "use strict";
  var LABEL = { passed: "Passed", needs_corrections: "Needs corrections", waiting: "Waiting for review" };
  var MARK = { right: "Right", partly: "Partly right", wrong: "Not yet" };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function num(n) { return String(Math.round(Number(n) * 10) / 10); }
  function pct(r) { return Math.round(Number(r.score) / Number(r.max_score) * 100); }
  function scoreText(r) { return num(r.score) + "/" + num(r.max_score); }
  function triesText(n) { return n + (n === 1 ? " try" : " tries"); }

  // opts: { userId, course, lesson, payload }. Resolves to rows, oldest first.
  function load(HUB, opts) {
    opts = opts || {};
    if (!HUB || !HUB.client) return Promise.resolve([]);
    var table = (window.HUB_SUPABASE && window.HUB_SUPABASE.table) || "submissions";
    var cols = "id,created_at,user_id,course,lesson" + (opts.payload ? ",learner,payload" : "");
    function ask(extra) {
      var q = HUB.client.from(table).select(cols + extra);
      if (opts.userId) q = q.eq("user_id", opts.userId);
      if (opts.course) q = q.eq("course", opts.course);
      if (opts.lesson) q = q.eq("lesson", String(opts.lesson));
      return q;
    }
    var REV = ",reviews(status,score,max_score,summary,feedback,reviewed_at)";
    return ask(REV + ",checks(feedback,pending)").then(function (r) {
      return r.error ? ask(REV) : r; // no checks table yet
    }).then(function (r) {
      if (!r.error && r.data) return r.data;
      return ask("").then(function (p) { return (!p.error && p.data) || []; }); // no reviews table yet
    }).then(function (rows) {
      return rows.map(function (x) {
        x.review = Array.isArray(x.reviews) ? (x.reviews[0] || null) : (x.reviews || null);
        x.check = Array.isArray(x.checks) ? (x.checks[0] || null) : (x.checks || null);
        return x;
      }).sort(function (a, b) { return String(a.created_at).localeCompare(String(b.created_at)); });
    }).catch(function () { return []; });
  }

  // rows -> { courseId: { lesson: { state, tries, first, last, newest } } }
  function byCourse(rows) {
    var out = {};
    rows.forEach(function (x) {
      if (!x.course) return;
      var c = out[x.course] = out[x.course] || {}, k = String(x.lesson);
      var l = c[k] = c[k] || { tries: 0, first: null, last: null, newest: null, passed: false };
      l.newest = x;
      if (x.review) {
        l.tries++; l.first = l.first || x.review; l.last = x.review;
        if (x.review.status === "passed") l.passed = true;
      }
    });
    Object.keys(out).forEach(function (c) {
      Object.keys(out[c]).forEach(function (k) {
        var l = out[c][k];
        l.state = l.passed ? "passed" : (l.newest.review ? l.newest.review.status : "waiting");
        l.check = l.state === "waiting" ? l.newest.check : null;
      });
    });
    return out;
  }

  function stats(lessons) {
    var s = { submitted: 0, passed: 0, fix: 0, waiting: 0, average: null }, sum = 0, n = 0;
    Object.keys(lessons || {}).forEach(function (k) {
      var l = lessons[k]; s.submitted++;
      if (l.state === "passed") s.passed++; else if (l.state === "waiting") s.waiting++; else s.fix++;
      if (l.last) { sum += pct(l.last); n++; }
    });
    if (n) s.average = Math.round(sum / n);
    return s;
  }

  // "5 of 6 right so far" for a submission that's only been checked instantly.
  function checkText(check) {
    var f = check.feedback || [], right = f.filter(function (x) { return x.result === "right"; }).length;
    return right + " of " + f.length + " right so far";
  }

  function feedbackHtml(review) {
    var items = Array.isArray(review.feedback) ? review.feedback : [];
    return (review.summary ? "<p>" + esc(review.summary) + "</p>" : "") +
      items.map(function (f) {
        var r = MARK[f.result] ? f.result : "partly";
        return '<div class="fb fb-' + r + '"><div class="fb-q">' + esc(f.q) + '</div><span class="fb-mark">' + MARK[r] + "</span>" +
          (f.note ? " " + esc(f.note) : "") + "</div>";
      }).join("");
  }

  // One course block: bar, week chips, then a row per submitted lesson.
  // opts: { href, admin }. Only courses with "reviews": true in catalog.json
  // are marked through the reviews table; the rest just say "Submitted".
  function courseHtml(course, lessons, opts) {
    lessons = lessons || {}; opts = opts || {};
    var unit = course.unit || "week", Unit = unit.charAt(0).toUpperCase() + unit.slice(1);
    var total = course.totalWeeks || 52, s = stats(lessons), chips = [];
    for (var n = 1; n <= total; n++) {
      var l = lessons[String(n)];
      var cls = !l ? "" : (l.state === "passed" ? " done pass" : (l.state === "waiting" ? " done" : " fix"));
      chips.push('<span class="wk' + cls + '"' + (l ? ' title="' + stateText(l) + '"' : "") + ">" + n + "</span>");
    }
    function stateText(l) { return !l.last && !course.reviews ? "Submitted" : LABEL[l.state]; }
    var bar = total ? Math.round(s.submitted / total * 100) : 0;
    var name = esc(course.name);
    var tally = [];
    if (s.average !== null) tally.push(s.passed + " passed", "average " + s.average + "%");
    if (s.fix) tally.push(s.fix + " to correct");
    if (s.waiting && s.average !== null) tally.push(s.waiting + " waiting for review");
    var rows = Object.keys(lessons).sort(function (a, b) { return a - b; }).map(function (k) {
      var l = lessons[k], bits = [stateText(l)];
      if (l.check && (l.check.feedback || []).length) bits.push(checkText(l.check));
      else if (l.last) {
        bits.push(scoreText(l.last) + " (" + pct(l.last) + "%)", triesText(l.tries));
        if (l.tries > 1) bits.push("first score " + scoreText(l.first));
      }
      var flag = opts.admin && l.tries >= 3 && l.state !== "passed" ? ' <span class="u-role">May need help</span>' : "";
      var head = "<b>" + Unit + " " + esc(k) + '</b> <span class="res-state ' + l.state + '">' + esc(bits.join(" · ")) + "</span>" + flag;
      var detail = l.check && (l.check.feedback || []).length ? l.check : l.last;
      return detail
        ? '<details class="res"><summary>' + head + '</summary><div class="res-body">' + feedbackHtml(detail) + "</div></details>"
        : '<div class="res">' + head + "</div>";
    }).join("");
    return '<div class="prog-row"><div class="pr-head"><div class="pr-name">' +
      (opts.href ? '<a href="' + esc(opts.href) + '">' + name + "</a>" : name) + "</div>" +
      '<div class="pr-count">' + s.submitted + " of " + total + " " + unit + "s submitted · " + bar + "%</div></div>" +
      '<div class="pr-bar"><i style="width:' + bar + '%"></i></div>' +
      (tally.length ? '<p class="res-tally">' + esc(tally.join(" · ")) + "</p>" : "") +
      '<div class="prog-weeks">' + chips.join("") + "</div>" + rows + "</div>";
  }

  window.HUB_RESULTS = {
    load: load, byCourse: byCourse, stats: stats, feedbackHtml: feedbackHtml, courseHtml: courseHtml, checkText: checkText,
    LABEL: LABEL, MARK: MARK, pct: pct, scoreText: scoreText, triesText: triesText
  };
})();
