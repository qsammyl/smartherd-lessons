/* CODECRAFT — small shared UI helpers.
 * Shows a toast when a not-yet-built menu item (marked .soon) is clicked.
 * These items are placeholders for features that arrive with user sign-in. */
(function () {
  "use strict";
  var current = null;

  function toast(msg) {
    if (current) { current.remove(); current = null; }
    var t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.textContent = msg;
    document.body.appendChild(t);
    current = t;
    requestAnimationFrame(function () { t.classList.add("show"); });
    setTimeout(function () {
      t.classList.remove("show");
      setTimeout(function () { if (t.parentNode) t.remove(); if (current === t) current = null; }, 300);
    }, 2600);
  }

  document.addEventListener("click", function (e) {
    var el = e.target.closest(".soon");
    if (!el) return;
    e.preventDefault();
    var label = (el.getAttribute("data-soon-label") || el.textContent || "This").replace(/\s*Soon\s*$/i, "").trim();
    toast(label + " is coming soon — part of the upcoming sign-in update.");
  });
})();
