/* Submission form: turns a lesson's answer form into a pre-filled GitHub issue
   on qsammyl/smartherd-lessons, so Claude can read and mark it.
   Answers are also kept as a draft in this browser (localStorage) until sent.
   Works on any <form class="submit-form" data-issue-title="...">. */
(function () {
  "use strict";
  var REPO = "https://github.com/qsammyl/smartherd-lessons/issues/new";
  var MAX_URL = 7000; // GitHub rejects very long URLs; past this we copy instead

  [].forEach.call(document.querySelectorAll("form.submit-form"), function (form) {
    var key = "smartherd:draft:" + (form.dataset.issueTitle || location.pathname);
    var msg = form.querySelector(".msg");
    var count = form.querySelector(".count");
    var fields = [].slice.call(form.querySelectorAll("textarea, input"));

    function say(text, cls) { if (msg) { msg.textContent = text; msg.className = "msg " + (cls || ""); } }

    function labelFor(el) {
      if (el.type === "checkbox") return (el.parentNode.textContent || "").trim();
      var l = form.querySelector('label[for="' + el.id + '"]');
      return l ? l.textContent.trim() : (el.name || el.id);
    }

    function answered() {
      return fields.filter(function (el) {
        return el.type === "checkbox" ? el.checked : el.value.trim() !== "";
      }).length;
    }
    function updateCount() {
      if (count) count.textContent = answered() + " of " + fields.length + " filled in";
    }

    // restore draft
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(key) || "{}"); } catch (e) {}
    fields.forEach(function (el) {
      if (!(el.id in saved)) return;
      if (el.type === "checkbox") el.checked = !!saved[el.id]; else el.value = saved[el.id];
    });
    function saveDraft() {
      var o = {};
      fields.forEach(function (el) { o[el.id] = el.type === "checkbox" ? el.checked : el.value; });
      try { localStorage.setItem(key, JSON.stringify(o)); } catch (e) {}
      updateCount();
    }
    form.addEventListener("input", saveDraft);
    form.addEventListener("change", saveDraft);
    updateCount();

    function buildBody() {
      var out = ["**" + form.dataset.issueTitle + "**", "",
        "Submitted from " + location.href + " on " + new Date().toString(), ""];
      [].forEach.call(form.querySelectorAll("fieldset"), function (fs) {
        var lg = fs.querySelector("legend");
        out.push("## " + (lg ? lg.textContent.trim() : "Answers"), "");
        [].forEach.call(fs.querySelectorAll("textarea, input"), function (el) {
          if (el.type === "checkbox") {
            out.push("- [" + (el.checked ? "x" : " ") + "] " + labelFor(el));
          } else {
            var v = el.value.trim() || "_(left blank)_";
            var fence = el.classList.contains("code") && el.value.trim();
            out.push("**" + labelFor(el) + "**", "", fence ? "```sql\n" + v + "\n```" : v, "");
          }
        });
        out.push("");
      });
      return out.join("\n");
    }

    function copy(text) {
      if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
      var t = document.createElement("textarea"); t.value = text; document.body.appendChild(t);
      t.select(); try { document.execCommand("copy"); } catch (e) {} document.body.removeChild(t);
      return Promise.resolve();
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var need = fields.filter(function (el) { return el.required && !el.value.trim(); });
      if (need.length) {
        say("Please answer every quiz question first. The cursor is now on the first empty one.", "err");
        need[0].focus();
        return;
      }
      var body = buildBody();
      var title = form.dataset.issueTitle;
      var url = REPO + "?title=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(body);
      if (url.length > MAX_URL) {
        copy(body).then(function () {
          window.open(REPO + "?title=" + encodeURIComponent(title) +
            "&body=" + encodeURIComponent("(Paste your answers here: they were copied to your clipboard.)"), "_blank", "noopener");
          say("Your answers were long, so they're copied to your clipboard. In the GitHub tab, delete the placeholder, paste, then click Create.", "ok");
        });
      } else {
        window.open(url, "_blank", "noopener");
        say("GitHub opened in a new tab with your answers filled in. Click Create there, then tell me in chat that you've submitted.", "ok");
      }
    });

    var copyBtn = form.querySelector("[data-copy]");
    if (copyBtn) copyBtn.addEventListener("click", function () {
      copy(buildBody()).then(function () { say("Copied. You can paste your answers into our chat instead.", "ok"); });
    });
  });
})();
