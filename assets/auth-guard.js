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
    var name = (profile && profile.full_name) || meta.full_name || meta.name ||
      (u.email ? u.email.split("@")[0] : "");
    HUB.name = name;
    var hero = document.getElementById("heroName");
    if (hero && name) hero.textContent = "Welcome back, " + name;

    [].forEach.call(document.querySelectorAll("[data-signout]"), function (el) {
      el.addEventListener("click", function (e) {
        e.preventDefault();
        sb.auth.signOut().then(function () { location.replace(LOGIN); })
          .catch(function () { location.replace(LOGIN); });
      });
    });

    // If the user signs out in another tab, reflect it here.
    sb.auth.onAuthStateChange(function (event, s) {
      if (!s) location.replace(LOGIN);
    });

    done();
  }
})();
