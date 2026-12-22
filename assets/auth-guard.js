/* CODECRAFT route guard + shared sign-in state (client-side).
 *
 * Every protected page loads this after supabase-config.js. If Supabase is
 * configured and there is NO signed-in session, the visitor is redirected to
 * the login page, so new/anonymous visitors never see the dashboard.
 *
 * It also sets up everything the other page scripts need, so they don't each
 * re-create a Supabase client:
 *
 *   window.HUB        = { configured, client, session, user, profile, role, name }
 *   window.HUB_READY  = a Promise that resolves to window.HUB once the auth
 *                       check (and the profile/role lookup) has finished.
 *
 * Any script can do:  window.HUB_READY.then(function (HUB) { ... })
 *
 * Role handling:
 *   - The signed-in user's row in `profiles` gives their role (learner | admin).
 *   - An admin gets <html class="is-admin">, which reveals [class~="admin-only"]
 *     navigation (hidden by default in style.css).
 *   - A page with <body data-admin> is admin-only: a non-admin is bounced to the
 *     dashboard.
 *
 * Greeting + sign-out:
 *   - Fills #heroName with the user's name if that element is present.
 *   - Wires any [data-signout] control to sign out and return to login.
 *
 * IMPORTANT (honest limitation): this hides the UI from people without an
 * account, but the static files (HTML, CSS, JS and data/*.json) are still
 * served by the host and can be fetched directly by anyone with the URL. This
 * is "soft" gating. Per-user DATA (profiles, enrollments, submissions) is a
 * real boundary though: it lives in Postgres behind Row Level Security, so one
 * learner cannot read another's rows even by calling the API directly. See README.
 */
(function () {
  "use strict";
  var LOGIN = "/login.html";
  var SUPA = "https://esm.sh/@supabase/supabase-js@2";

  function reveal() { document.documentElement.classList.remove("auth-pending"); }

  var CFG = window.HUB_SUPABASE || {};
  var configured = CFG.url && CFG.anonKey && CFG.anonKey.indexOf("PASTE_") !== 0;

  var HUB = window.HUB = window.HUB || {};
  HUB.configured = !!configured;
  HUB.client = null;
  HUB.session = null;
  HUB.user = null;
  HUB.profile = null;
  HUB.role = "learner";
  HUB.name = "";

  var _resolve;
  window.HUB_READY = new Promise(function (res) { _resolve = res; });
  function done() { _resolve(HUB); }

  // Mobile drawer nav: wire it up regardless of auth/config state.
  setupMobileNav();

  // Not set up yet: don't lock anyone out, and let data scripts fall back.
  if (!configured) { reveal(); done(); return; }

  import(SUPA).then(function (mod) {
    var sb = mod.createClient(CFG.url, CFG.anonKey);
    HUB.client = sb;
    return sb.auth.getSession().then(function (res) {
      var session = res && res.data && res.data.session;
      if (!session) { location.replace(LOGIN); return; }
      HUB.session = session;
      HUB.user = session.user || {};

      return sb.from("profiles")
        .select("role,full_name,email")
        .eq("id", HUB.user.id)
        .maybeSingle()
        .then(function (pr) {
          var profile = (pr && pr.data) || null;
          // Self-heal: if the trigger/backfill missed this user, create a
          // learner profile row (RLS only allows role 'learner' here).
          if (!profile) {
            var meta = HUB.user.user_metadata || {};
            sb.from("profiles").insert({
              id: HUB.user.id,
              email: HUB.user.email,
              full_name: meta.full_name || meta.name || null
            }).then(function () {}, function () {});
          }
          finish(sb, profile);
        }, function () {
          finish(sb, null); // profiles not set up yet -> treat as learner
        });
    });
  }).catch(function () {
    // If the auth library can't load, don't trap the user on a blank page.
    reveal();
    done();
  });

  function finish(sb, profile) {
    var role = (profile && profile.role) || "learner";
    HUB.profile = profile;
    HUB.role = role;

    // Admin-only page: bounce anyone who isn't an admin.
    if (document.body && document.body.hasAttribute("data-admin") && role !== "admin") {
      location.replace("/index.html");
      return;
    }
    if (role === "admin") document.documentElement.classList.add("is-admin");

    reveal();

    var u = HUB.user, meta = u.user_metadata || {};
    var storedName = ((profile && profile.full_name) || meta.full_name || meta.name || "").trim();
    HUB.name = storedName || (u.email ? u.email.split("@")[0] : "");
    updateGreeting();

    [].forEach.call(document.querySelectorAll("[data-signout]"), function (el) {
      el.addEventListener("click", function (e) {
        e.preventDefault();
        sb.auth.signOut().then(function () { location.replace(LOGIN); })
          .catch(function () { location.replace(LOGIN); });
      });
    });

    // Keep the shared session fresh. supabase-js refreshes the access token in
    // the background (and fires this with a new session); if we don't copy it
    // back, HUB.session keeps the page-load token, which expires after ~1h and
    // makes submissions fail with "JWT expired". If the user signs out in
    // another tab (s is null), reflect it here.
    sb.auth.onAuthStateChange(function (event, s) {
      if (!s) { location.replace(LOGIN); return; }
      HUB.session = s;
      HUB.user = s.user || HUB.user;
    });

    done();

    // First (or any) login where we still don't have a name: ask for it, so an
    // admin can tell who an email address belongs to. See askForName below.
    if (!storedName) askForName(sb);
  }

  function updateGreeting() {
    var hero = document.getElementById("heroName");
    if (hero && HUB.name) hero.textContent = "Welcome back, " + HUB.name;
  }

  // On app pages (those with a .app sidebar) add a mobile top bar with a menu
  // button that slides the sidebar in as an off-canvas drawer. The sidebar and
  // bar are styled in style.css; this only wires the open/close behaviour, and
  // is a no-op on lesson pages (which have no .app sidebar) and if already set.
  function setupMobileNav() {
    var app = document.querySelector(".app");
    if (!app) return;
    var sidebar = app.querySelector(".sidebar");
    if (!sidebar || app.querySelector(".mnav-bar")) return;

    var bar = document.createElement("div");
    bar.className = "mnav-bar";
    bar.innerHTML =
      '<button type="button" class="mnav-btn" aria-label="Open menu" aria-expanded="false" aria-controls="appSidebar">' +
        '<svg class="icn" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>' +
      '<span class="mnav-brand"><span class="mark">C</span> CODECRAFT</span>';
    var backdrop = document.createElement("div");
    backdrop.className = "mnav-backdrop";
    app.insertBefore(bar, app.firstChild);
    app.appendChild(backdrop);
    if (!sidebar.id) sidebar.id = "appSidebar";

    var btn = bar.querySelector(".mnav-btn");
    function open() { app.classList.add("mnav-open"); document.body.classList.add("mnav-lock"); btn.setAttribute("aria-expanded", "true"); }
    function close() { app.classList.remove("mnav-open"); document.body.classList.remove("mnav-lock"); btn.setAttribute("aria-expanded", "false"); }
    btn.addEventListener("click", function () { app.classList.contains("mnav-open") ? close() : open(); });
    backdrop.addEventListener("click", close);
    sidebar.addEventListener("click", function (e) { if (e.target.closest("a")) close(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  // A small blocking card that lets the signed-in user type their name. It
  // reuses the auth-* styles from style.css. Saving writes profiles.full_name
  // (allowed by the "update own profile not role" policy); if that fails it
  // never traps the user — a "continue for now" link appears and they are
  // asked again next time.
  function askForName(sb) {
    var u = HUB.user || {};
    if (document.getElementById("namegate")) return;
    var wrap = document.createElement("div");
    // "appwrap" carries the themed CSS variables (light + dark) that the
    // auth-* card styles rely on; "namegate" makes it a centered overlay.
    wrap.className = "appwrap namegate";
    wrap.id = "namegate";
    wrap.innerHTML =
      '<div class="auth-card" role="dialog" aria-modal="true" aria-labelledby="ngTitle">' +
        '<div class="auth-brand"><span class="mark">C</span> CODECRAFT</div>' +
        '<h1 id="ngTitle">What should we call you?</h1>' +
        '<p class="auth-sub">Add your name so your tutor can see whose work is whose. ' +
          "You're signed in as " + esc(u.email || "") + ".</p>" +
        '<div class="auth-field">' +
          '<label for="ngName">Your name</label>' +
          '<input id="ngName" type="text" autocomplete="name" maxlength="120" ' +
            'placeholder="First and last name">' +
        "</div>" +
        '<button type="button" class="auth-btn" id="ngSave">Save and continue</button>' +
        '<p class="auth-status" id="ngStatus" role="status"></p>' +
        '<p class="auth-status" id="ngSkip" hidden>' +
          '<a href="#" id="ngSkipLink">Continue without this for now</a></p>' +
      "</div>";
    document.body.appendChild(wrap);

    var input = wrap.querySelector("#ngName");
    var btn = wrap.querySelector("#ngSave");
    var st = wrap.querySelector("#ngStatus");
    var skip = wrap.querySelector("#ngSkip");
    input.focus();

    function setSt(m, c) { st.textContent = m || ""; st.className = "auth-status" + (c ? " " + c : ""); }
    function close() { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }

    function save() {
      var val = (input.value || "").trim().replace(/\s+/g, " ");
      if (val.length < 2) { setSt("Please type your name.", "err"); input.focus(); return; }
      btn.disabled = true; setSt("Saving…", "busy");
      sb.from("profiles").update({ full_name: val }).eq("id", u.id).select("id")
        .then(function (r) {
          if (r.error) throw r.error;
          if (r.data && r.data.length) return r;          // updated existing row
          return sb.from("profiles").insert({ id: u.id, email: u.email, full_name: val });
        })
        .then(function (r) {
          if (r && r.error) throw r.error;
          HUB.name = val;
          HUB.profile = HUB.profile || {};
          HUB.profile.full_name = val;
          updateGreeting();
          close();
        })
        .catch(function (e) {
          setSt((e && e.message) || "Could not save your name. Please try again.", "err");
          btn.disabled = false;
          skip.hidden = false;   // never trap the learner if saving fails
        });
    }

    btn.addEventListener("click", save);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); save(); }
    });
    wrap.querySelector("#ngSkipLink").addEventListener("click", function (e) {
      e.preventDefault(); close();
    });
  }
})();
