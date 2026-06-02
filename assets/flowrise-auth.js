/*
 * Flowrise auth glue (Netlify Identity).
 * - Wires [data-auth="login|signup|logout"] buttons to the Identity widget.
 * - Keeps the `nf_jwt` cookie fresh so Netlify's role-based redirects (see
 *   netlify.toml) can gate /portal.html and /onboarding.html server-side.
 * - On a guarded page set `window.FLW_GUARD = true` BEFORE this script loads;
 *   unauthenticated visitors are bounced to /login.html (client fallback —
 *   the server redirect is the real enforcement) and a no-plan banner shows
 *   for signed-in users without the owner/paid role.
 * Requires the Identity widget on the page:
 *   <script src="https://identity.netlify.com/v1/netlify-identity-widget.js"></script>
 */
(function () {
  function setJwt(user) {
    if (user && user.token && user.token.access_token) {
      var secure = location.protocol === "https:" ? ";Secure" : "";
      document.cookie = "nf_jwt=" + user.token.access_token + ";path=/;SameSite=Lax" + secure;
    }
  }
  function clearJwt() {
    document.cookie = "nf_jwt=;path=/;expires=Thu, 01 Jan 1970 00:00:00 GMT";
  }
  function roles(user) {
    return (user && user.app_metadata && user.app_metadata.roles) || [];
  }
  function hasAccess(user) {
    var r = roles(user);
    return r.indexOf("owner") > -1 || r.indexOf("paid") > -1;
  }

  function bindButtons() {
    var idt = window.netlifyIdentity;
    if (!idt) return;
    document.querySelectorAll('[data-auth="login"]').forEach(function (b) {
      b.addEventListener("click", function (e) { e.preventDefault(); idt.open("login"); });
    });
    document.querySelectorAll('[data-auth="signup"]').forEach(function (b) {
      b.addEventListener("click", function (e) { e.preventDefault(); idt.open("signup"); });
    });
    document.querySelectorAll('[data-auth="logout"]').forEach(function (b) {
      b.addEventListener("click", function (e) { e.preventDefault(); idt.logout(); });
    });
  }

  function showUser(user) {
    document.querySelectorAll("[data-user-email]").forEach(function (el) { el.textContent = user.email; });
    if (window.FLW_GUARD) {
      var banner = document.getElementById("flw-access-banner");
      if (banner) banner.style.display = hasAccess(user) ? "none" : "";
    }
  }

  function start() {
    var idt = window.netlifyIdentity;
    if (!idt) return;

    idt.on("init", function (user) {
      bindButtons();
      if (user) {
        user.jwt().then(function () { setJwt(user); }).catch(function () {});
        showUser(user);
      }
      if (window.FLW_GUARD && !user) {
        window.location.replace("/login.html");
      }
    });

    idt.on("login", function (user) {
      user.jwt(true).then(function () {
        setJwt(user);
        window.location.assign("/portal.html");
      });
      idt.close();
    });

    idt.on("logout", function () {
      clearJwt();
      window.location.assign("/login.html");
    });

    idt.on("error", function (err) {
      // Surfaces e.g. "failed to load settings from /.netlify/identity" when
      // Identity isn't enabled/deployed yet. Check the console if login won't open.
      console.error("Netlify Identity error:", err);
    });

    // Pin the API endpoint to the current origin so the widget never guesses the
    // wrong domain. Fixes the "/.netlify/identity returns nothing valid" failure
    // when the site is served on a non-primary/alias domain. Override if needed with:
    //   <meta name="netlify-identity-api" content="https://flowrise.cloud/.netlify/identity">
    var apiMeta = document.querySelector('meta[name="netlify-identity-api"]');
    var apiUrl =
      (apiMeta && apiMeta.getAttribute("content")) ||
      (location.origin && location.origin !== "null" ? location.origin + "/.netlify/identity" : "");
    idt.init(apiUrl ? { APIUrl: apiUrl } : {});
  }

  if (document.readyState !== "loading") start();
  else document.addEventListener("DOMContentLoaded", start);
})();
