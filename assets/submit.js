/* CODECRAFT — submission boxes.
 *
 * Progressive and framework-free. Each box is:
 *   <section class="submit-box" data-course="sql" data-lesson="1" data-title="...">
 *     ...one or more .sb-field with an [data-key] input/textarea...
 *     <button data-sb-submit>  <button data-sb-copy>  <span data-sb-status>
 *   </section>
 * A field with data-key="name" is treated as the learner's name. Every other
 * data-key goes into the submission payload.
 *
 * Behaviour:
 *   - Typing is auto-saved in the browser (localStorage) so nothing is lost.
 *   - "Submit for review" sends to Supabase when a key is configured; if not,
 *     it saves locally and nudges the learner to use "Copy my answers".
 *   - "Copy my answers" puts a tidy text block on the clipboard to paste in chat.
 *
 * Optional extras (used by the SQL Server course):
 *   - data-issue-title="SQL Day NN submission" on the section: "Submit" also
 *     opens a pre-filled GitHub issue, which is where that course is marked.
 *   - <fieldset><legend> groups become headings in the issue.
 *   - "required" on a field: it must be filled in before anything is sent.
 *   - class="code" on a textarea: the answer is sent as a SQL code block.
 *   - checkboxes with a data-key are sent as ticked / not ticked.
 */
(function () {
  "use strict";

  var CFG = window.HUB_SUPABASE || {};
  var CONFIGURED = CFG.url && CFG.anonKey && CFG.anonKey.indexOf("PASTE_") !== 0;

  var ISSUES = "https://github.com/qsammyl/smartherd-lessons/issues/new";
  var MAX_URL = 7000; // GitHub rejects very long links; past this we copy instead

  function $all(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }

  function fieldsOf(box) {
    return $all(box, "[data-key]");
  }

  function isCheck(el) { return el.type === "checkbox"; }
  function valueOf(el) { return isCheck(el) ? (el.checked ? "yes" : "no") : el.value; }
  function isFilled(el) { return isCheck(el) ? el.checked : el.value.trim() !== ""; }

  function labelFor(el) {
    var field = el.closest(".sb-field");
    if (!field) return el.getAttribute("data-key") || "";
    var label = field.querySelector("label");
    if (!label) return el.getAttribute("data-key") || "";
    var clone = label.cloneNode(true);
    var hint = clone.querySelector(".hint");
    if (hint) hint.remove();
    return clone.textContent.trim().replace(/\s+/g, " ");
  }

  function storeKey(box) {
    return "hub.submit." + (box.getAttribute("data-course") || "x") + "." + (box.getAttribute("data-lesson") || "x");
  }

  function readValues(box) {
    var out = {};
    fieldsOf(box).forEach(function (el) { out[el.getAttribute("data-key")] = valueOf(el); });
    return out;
  }

  function writeValues(box, values) {
    if (!values) return;
    fieldsOf(box).forEach(function (el) {
      var k = el.getAttribute("data-key");
      if (isCheck(el)) el.checked = values[k] === "yes" || values[k] === true;
      else if (typeof values[k] === "string") el.value = values[k];
    });
  }

  function niceTime(iso) {
    try {
      var d = new Date(iso);
      return d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) +
        " at " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    } catch (e) { return iso; }
  }

  function saveLocal(box, extra) {
    var rec = { values: readValues(box), savedAt: new Date().toISOString() };
    if (extra) for (var k in extra) rec[k] = extra[k];
    try { localStorage.setItem(storeKey(box), JSON.stringify(rec)); } catch (e) {}
    return rec;
  }

  function loadLocal(box) {
    try { return JSON.parse(localStorage.getItem(storeKey(box)) || "null"); } catch (e) { return null; }
  }

  function composeText(box) {
    var lines = [];
    lines.push((CFG.brand || "CODECRAFT") + " — submission");
    lines.push("Course: " + (box.getAttribute("data-course") || ""));
    lines.push("Lesson: " + (box.getAttribute("data-title") || box.getAttribute("data-lesson") || ""));
    fieldsOf(box).forEach(function (el) {
      if (el.getAttribute("data-key") === "name" && el.value.trim()) lines.push("Name: " + el.value.trim());
    });
    lines.push("Date: " + new Date().toLocaleString());
    lines.push("");
    fieldsOf(box).forEach(function (el) {
      if (el.getAttribute("data-key") === "name") return;
      lines.push("— " + labelFor(el) + " —");
      lines.push(valueOf(el).trim() || "(left blank)");
      lines.push("");
    });
    return lines.join("\n").trim() + "\n";
  }

  function payloadOf(box) {
    var learner = "", answers = {};
    fieldsOf(box).forEach(function (el) {
      var k = el.getAttribute("data-key");
      if (k === "name") learner = el.value.trim();
      else answers[labelFor(el) || k] = valueOf(el);
    });
    return { learner: learner, answers: answers };
  }

  function setStatus(statusEl, text, cls) {
    if (!statusEl) return;
    statusEl.textContent = text || "";
    statusEl.className = "sb-status" + (cls ? " " + cls : "");
  }

  function filledSomething(box) {
    return fieldsOf(box).some(function (el) {
      return el.getAttribute("data-key") !== "name" && isFilled(el);
    });
  }

  function issueBody(box) {
    var out = ["**" + box.getAttribute("data-issue-title") + "**", "",
      "Submitted from " + location.href.split("#")[0] + " on " + new Date().toString(), ""];
    var lastGroup = null;
    fieldsOf(box).forEach(function (el) {
      if (el.getAttribute("data-key") === "name") return;
      var group = el.closest("fieldset");
      if (group && group !== lastGroup) {
        var lg = group.querySelector("legend");
        out.push("## " + (lg ? lg.textContent.trim() : "Answers"), "");
        lastGroup = group;
      }
      if (isCheck(el)) { out.push("- [" + (el.checked ? "x" : " ") + "] " + labelFor(el), ""); return; }
      var v = el.value.trim();
      out.push("**" + labelFor(el) + "**", "",
        !v ? "_(left blank)_" : (el.classList.contains("code") ? "```sql\n" + v + "\n```" : v), "");
    });
    return out.join("\n");
  }

  function issueUrl(title, body) {
    return ISSUES + "?title=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(body);
  }

  // Opens the pre-filled issue. Resolves to { opened, pasted, url }. Must be
  // called straight from the click so the browser doesn't block the new tab.
  function openIssue(box) {
    var title = box.getAttribute("data-issue-title"), body = issueBody(box);
    function open(url, pasted) {
      var w = window.open(url, "_blank");
      if (w) { try { w.opener = null; } catch (e) {} }
      return { opened: !!w, pasted: pasted, url: url };
    }
    var url = issueUrl(title, body);
    if (url.length <= MAX_URL) return Promise.resolve(open(url, false));
    return copyText(body).then(function () {
      return open(issueUrl(title, "(Delete this line and paste your answers here. They are on your clipboard.)"), true);
    });
  }

  function sendToSupabase(box) {
    var p = payloadOf(box);
    // user_id is left off on purpose: the column defaults to auth.uid(), so the
    // row is stamped with whoever is signed in. That attribution is what the
    // dashboard and admin console read back as "progress".
    var body = {
      course: box.getAttribute("data-course") || "",
      lesson: String(box.getAttribute("data-lesson") || ""),
      learner: p.learner,
      payload: { title: box.getAttribute("data-title") || "", answers: p.answers }
    };
    // Send the signed-in user's token so the insert runs as "authenticated"
    // and auth.uid() is set. The auth guard puts the session on window.HUB.
    var ready = window.HUB_READY || Promise.resolve(window.HUB || {});
    return ready.then(function (HUB) {
      var token = (HUB && HUB.session && HUB.session.access_token) || CFG.anonKey;
      return fetch(CFG.url.replace(/\/$/, "") + "/rest/v1/" + (CFG.table || "submissions"), {
        method: "POST",
        headers: {
          "apikey": CFG.anonKey,
          "Authorization": "Bearer " + token,
          "Content-Type": "application/json",
          "Prefer": "return=minimal"
        },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (!res.ok) {
          return res.text().then(function (t) {
            throw new Error("HTTP " + res.status + (t ? ": " + t.slice(0, 160) : ""));
          });
        }
        return true;
      });
    });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        document.execCommand("copy"); document.body.removeChild(ta); resolve();
      } catch (e) { reject(e); }
    });
  }

  function showSaved(box) {
    var savedEl = box.querySelector("[data-sb-saved]");
    if (!savedEl) return;
    var rec = loadLocal(box);
    if (!rec) { savedEl.textContent = ""; return; }
    if (rec.submittedAt && box.getAttribute("data-issue-title")) savedEl.textContent = "Sent to GitHub " + niceTime(rec.submittedAt) + ". It only counts once you've clicked Create there. You can update and submit again.";
    else if (rec.submittedAt) savedEl.textContent = "Submitted " + niceTime(rec.submittedAt) + ". You can update and submit again.";
    else if (rec.savedAt) savedEl.textContent = "Draft saved on this device, " + niceTime(rec.savedAt) + ".";
  }

  // Shows the learner's latest review at the top of the box and a note under
  // each question. Answers already marked right are locked, so a retry only
  // needs the rest. Needs results.js on the page; without it nothing changes.
  function showReview(box) {
    var R = window.HUB_RESULTS;
    if (!R || !window.HUB_READY) return Promise.resolve();
    var course = box.getAttribute("data-course"), lesson = box.getAttribute("data-lesson");
    return window.HUB_READY.then(function (HUB) {
      if (!HUB || !HUB.client || !HUB.user) return;
      return R.load(HUB, { userId: HUB.user.id, course: course, lesson: lesson, payload: true }).then(function (rows) {
        var l = (R.byCourse(rows)[course] || {})[String(lesson)];
        if (!l) return;
        $all(box, ".sb-review, .fb").forEach(function (n) { n.remove(); });

        // On a new device the box is empty: start from what they last sent.
        var sent = (l.newest.payload && l.newest.payload.answers) || {};
        var blank = !filledSomething(box);
        var notes = {};
        if (l.last) (l.last.feedback || []).forEach(function (f) { notes[f.q] = f; });
        var checked = (l.check && l.check.feedback) || [];
        checked.forEach(function (f) { notes[f.q] = f; }); // newer than the last review

        fieldsOf(box).forEach(function (el) {
          if (el.getAttribute("data-key") === "name") return;
          var q = labelFor(el), f = notes[q];
          var lock = typeof sent[q] === "string" &&
            (l.state === "passed" || (l.state === "needs_corrections" && f && f.result === "right"));
          if ((blank || lock) && typeof sent[q] === "string") {
            if (isCheck(el)) el.checked = sent[q] === "yes"; else el.value = sent[q];
          }
          if (isCheck(el) || el.tagName === "SELECT") el.disabled = !!lock; else el.readOnly = !!lock;
          if (f && R.MARK[f.result]) {
            var d = document.createElement("div");
            d.className = "fb fb-" + f.result;
            var m = document.createElement("span");
            m.className = "fb-mark"; m.textContent = R.MARK[f.result];
            d.appendChild(m);
            if (f.note) d.appendChild(document.createTextNode(" " + f.note));
            el.closest(".sb-field").appendChild(d);
          }
        });

        var head = R.LABEL[l.state], text = "";
        if (l.last) head += " · " + R.scoreText(l.last) + " (" + R.pct(l.last) + "%) · " + R.triesText(l.tries);
        var toFix = checked.filter(function (f) { return f.result !== "right"; }).length;
        if (checked.length) {
          head = R.checkText(l.check);
          text = (l.check.pending ? "Your own-words answers will be reviewed next, usually the next weekday morning. " : "") +
            (toFix ? "You can fix the ones marked below and submit again now. That won't count as an extra try." : "Everything checked so far is right.");
        } else if (l.state === "waiting") text = l.last ? "Your corrections are in. The notes below are from your last try." : "Your answers are in. Your score and corrections will show here once they've been reviewed.";
        else {
          text = l.last.summary || "";
          if (l.state === "needs_corrections") text += (text ? " " : "") + "Fix the answers marked below and submit again. The ones you got right are locked.";
        }
        var p = document.createElement("div");
        p.className = "sb-review " + l.state;
        var b = document.createElement("b"); b.textContent = head; p.appendChild(b);
        if (text) { var t = document.createElement("p"); t.textContent = text; p.appendChild(t); }
        box.insertBefore(p, box.firstChild);
        showNext(box, p);
        var btn = box.querySelector("[data-sb-submit]");
        if (btn) btn.hidden = l.state === "passed";
      });
    }).catch(function () {});
  }

  // Submitting a lesson opens the next one. Boxes with data-lessons (the path
  // to the course's lessons.json) get a link to it.
  function showNext(box, panel) {
    var src = box.getAttribute("data-lessons"), next = Number(box.getAttribute("data-lesson")) + 1;
    if (!src) return;
    fetch(src, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      var e = (d.entries || []).filter(function (x) { return Number(x.lesson) === next; })[0];
      var p = document.createElement("p");
      if (e) {
        var a = document.createElement("a");
        a.href = "../" + e.file; a.textContent = e.title;
        p.appendChild(document.createTextNode("Next up: ")); p.appendChild(a);
      } else if (d.total && next > d.total) p.textContent = "That was the last lesson. Well done.";
      else p.textContent = "Lesson " + next + " is still being written. It'll open on your course page as soon as it's ready.";
      panel.appendChild(p);
    }).catch(function () {});
  }

  // Asks the server to mark what a computer can mark (queries and multiple
  // choice). If that fails, the submission just waits for the normal review.
  function instantCheck(box) {
    if (!window.HUB_RESULTS || !window.HUB_READY) return Promise.resolve();
    return window.HUB_READY.then(function (HUB) {
      if (!HUB || !HUB.session) return;
      return HUB.client.auth.getSession().then(function (r) {
        var token = ((r && r.data && r.data.session) || HUB.session).access_token;
        return fetch(CFG.url.replace(/\/$/, "") + "/functions/v1/check-submission", {
          method: "POST",
          headers: { "apikey": CFG.anonKey, "Authorization": "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify({ course: box.getAttribute("data-course"), lesson: box.getAttribute("data-lesson") })
        });
      });
    }).catch(function () {});
  }

  function wire(box) {
    var rec = loadLocal(box);
    if (rec && rec.values) writeValues(box, rec.values);
    else if (box.getAttribute("data-issue-title")) {
      // Pick up a draft typed into the first version of this form.
      try {
        writeValues(box, JSON.parse(localStorage.getItem("smartherd:draft:" + box.getAttribute("data-issue-title")) || "null"));
      } catch (e) {}
    }
    showSaved(box);

    // Fill in the signed-in person's name if the box is still empty.
    var nameEl = box.querySelector('[data-key="name"]');
    if (nameEl && window.HUB_READY) {
      window.HUB_READY.then(function (HUB) {
        if (HUB && HUB.name && !nameEl.value.trim()) nameEl.value = HUB.name;
      });
    }

    showReview(box);

    var statusEl = box.querySelector("[data-sb-status]");
    var submitBtn = box.querySelector("[data-sb-submit]");
    var copyBtn = box.querySelector("[data-sb-copy]");

    var t;
    fieldsOf(box).forEach(function (el) {
      el.addEventListener("input", function () {
        clearTimeout(t);
        t = setTimeout(function () { saveLocal(box); showSaved(box); }, 500);
      });
    });

    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        saveLocal(box);
        copyText(composeText(box)).then(function () {
          setStatus(statusEl, "Copied. Paste it into our chat to submit.", "ok");
        }).catch(function () {
          setStatus(statusEl, "Could not copy automatically — select the text and copy it.", "err");
        });
      });
    }

    function submitAsIssue() {
      submitBtn.disabled = true;
      setStatus(statusEl, "Opening GitHub…", "busy");
      var issue = openIssue(box);
      // The hub copy is what moves the progress bar. Marking doesn't depend on it.
      var hub = CONFIGURED
        ? sendToSupabase(box).then(function () { return true; }, function () { return false; })
        : Promise.resolve(false);
      Promise.all([issue, hub]).then(function (r) {
        var res = r[0], text;
        saveLocal(box, { submittedAt: new Date().toISOString() });
        showSaved(box);
        if (!res.opened) text = "Your browser blocked the new tab. Open it here: ";
        else if (res.pasted) text = "Your answers were too long for a link, so they're on your clipboard. In the GitHub tab, delete the placeholder, paste, then click Create.";
        else text = "GitHub opened in a new tab with your answers filled in. Click Create there to finish.";
        setStatus(statusEl, text, res.opened ? "ok" : "err");
        if (!res.opened) {
          var a = document.createElement("a");
          a.href = res.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = "GitHub issue";
          statusEl.appendChild(a);
          if (res.pasted) statusEl.appendChild(document.createTextNode(", then paste your answers (they're on your clipboard)."));
        }
        if (!r[1]) statusEl.appendChild(document.createTextNode(" (Your progress bar on the hub couldn't be updated this time. Marking isn't affected.)"));
      }).catch(function () {
        setStatus(statusEl, "Couldn't open GitHub. Your work is saved here; use “Copy my answers” and paste it into our chat.", "err");
      }).then(function () { submitBtn.disabled = false; });
    }

    if (submitBtn) {
      submitBtn.addEventListener("click", function () {
        clearTimeout(t); // a pending draft save would overwrite the "submitted" note
        if (!filledSomething(box)) {
          setStatus(statusEl, "Fill in at least one answer first.", "err");
          return;
        }
        var missing = fieldsOf(box).filter(function (el) { return el.required && !isFilled(el); });
        if (missing.length) {
          setStatus(statusEl, "Please answer every quiz question first. The cursor is on the first empty one.", "err");
          missing[0].focus();
          return;
        }
        saveLocal(box);
        if (box.getAttribute("data-issue-title")) { submitAsIssue(); return; }
        if (!CONFIGURED) {
          saveLocal(box, { submittedAt: new Date().toISOString() });
          showSaved(box);
          setStatus(statusEl, "Saved on this device. Online submitting isn't switched on yet — use “Copy my answers” and paste them into our chat.", "ok");
          return;
        }
        submitBtn.disabled = true;
        setStatus(statusEl, "Sending…", "busy");
        sendToSupabase(box).then(function () {
          saveLocal(box, { submittedAt: new Date().toISOString() });
          showSaved(box);
          if (!window.HUB_RESULTS) { setStatus(statusEl, "Submitted. Thank you, it has been received.", "ok"); return; }
          setStatus(statusEl, "Submitted. Checking your answers…", "busy");
          return instantCheck(box).then(function () { return showReview(box); }).then(function () {
            setStatus(statusEl, "Submitted. See the top of this box for how it went.", "ok");
            var top = box.querySelector(".sb-review");
            if (top) top.scrollIntoView({ block: "center", behavior: "smooth" });
          });
        }).catch(function (err) {
          setStatus(statusEl, "Could not send (" + err.message + "). Your work is saved here; try “Copy my answers” to send it in chat.", "err");
        }).then(function () {
          submitBtn.disabled = false;
        });
      });
    }
  }

  function init() { $all(document, ".submit-box").forEach(wire); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
