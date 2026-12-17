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
 */
(function () {
  "use strict";

  var CFG = window.HUB_SUPABASE || {};
  var CONFIGURED = CFG.url && CFG.anonKey && CFG.anonKey.indexOf("PASTE_") !== 0;

  function $all(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }

  function fieldsOf(box) {
    return $all(box, "[data-key]");
  }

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
    fieldsOf(box).forEach(function (el) { out[el.getAttribute("data-key")] = el.value; });
    return out;
  }

  function writeValues(box, values) {
    if (!values) return;
    fieldsOf(box).forEach(function (el) {
      var k = el.getAttribute("data-key");
      if (typeof values[k] === "string") el.value = values[k];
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
      lines.push(el.value.trim() || "(left blank)");
      lines.push("");
    });
    return lines.join("\n").trim() + "\n";
  }

  function payloadOf(box) {
    var learner = "", answers = {};
    fieldsOf(box).forEach(function (el) {
      var k = el.getAttribute("data-key");
      if (k === "name") learner = el.value.trim();
      else answers[labelFor(el) || k] = el.value;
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
      return el.getAttribute("data-key") !== "name" && el.value.trim() !== "";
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
    if (rec.submittedAt) savedEl.textContent = "Submitted " + niceTime(rec.submittedAt) + ". You can update and submit again.";
    else if (rec.savedAt) savedEl.textContent = "Draft saved on this device, " + niceTime(rec.savedAt) + ".";
  }

  function wire(box) {
    var rec = loadLocal(box);
    if (rec && rec.values) writeValues(box, rec.values);
    showSaved(box);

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

    if (submitBtn) {
      submitBtn.addEventListener("click", function () {
        if (!filledSomething(box)) {
          setStatus(statusEl, "Fill in at least one answer first.", "err");
          return;
        }
        saveLocal(box);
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
          setStatus(statusEl, "Submitted. Thank you — it has been received.", "ok");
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
