/* CODECRAFT route guard (client-side).
 *
 * Every protected page loads this after supabase-config.js. If Supabase is
 * configured and there is NO signed-in session, the visitor is redirected to
 * the login page, so new/anonymous visitors never see the dashboard.
 *
 * Until a real anon key is set in supabase-config.js, gating stays OFF so the
 * site keeps working during setup. It turns on automatically once the key is in.
 *
 * It also:
 *   - greets the signed-in user (fills #heroName if present), and
 *   - wires any [data-signout] control to sign out and return to login.
 *
 * IMPORTANT (honest limitation): this hides the UI from people without an
 * account, but the static files (HTML, CSS, JS and data/*.json) are still
 * served by the host and can be fetched directly by anyone with the URL.
 * This is "soft" gating. For hard protection, the lesson content must live
 * behind the database with Row Level Security and be fetched with the user's
 * token. See README.
 */
(function () {
  "use strict";
  var LOGIN = "/login.html";

  function reveal() { document.documentElement.classList.remove("auth-pending"); }

  var CFG = window.HUB_SUPABASE || {};
  var configured = CFG.url && CFG.anonKey && CFG.anonKey.indexOf("PASTE_") !== 0;

  // Not set up yet: don't lock anyone out.
  if (!configured) { reveal(); return; }

  import("https://esm.sh/@supabase/supabase-js@2").then(function (mod) {
    var sb = mod.createClient(CFG.url, CFG.anonKey);
    return sb.auth.getSession().then(function (res) {
      var session = res && res.data && res.data.session;
      if (!session) { location.replace(LOGIN); return; }

      reveal();

      var u = session.user || {};
      var meta = u.user_metadata || {};
      var name = meta.full_name || meta.name || (u.email ? u.email.split("@")[0] : "");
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
    });
  }).catch(function () {
    // If the auth library can't load, don't trap the user on a blank page.
    reveal();
  });
})();
