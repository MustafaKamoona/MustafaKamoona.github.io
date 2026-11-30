/* Privacy-friendly visitor analytics (Cloudflare Web Analytics, cookie-free).
   Status: INACTIVE until a site token is pasted below. The token is the public site
   identifier shown in the Cloudflare dashboard snippet (data-cf-beacon), not a secret.

   - Loads only on the live site (not on localhost or file previews).
   - Respects "Global Privacy Control" and "Do Not Track" browser signals.
   - Page views only: no custom events, and nothing typed into the tools is ever sent.
   - Each Instrumentation Lab module is a separate page, so per-tool popularity is visible
     as page views (tools.html, lab-signals.html, lab-loop.html, lab-process.html, lab-control.html).
   Setup: see README.md, section "Visitor analytics". Privacy notice: privacy.html. */
(function () {
  "use strict";
  var CF_TOKEN = "";   // <- paste the token from Cloudflare > Web Analytics > Manage site > JS snippet
  if (!/^[A-Za-z0-9]{16,64}$/.test(CF_TOKEN)) return;            // not configured (or malformed): do nothing
  if (window.location.hostname !== "mustafakamoona.github.io") return;
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || window.doNotTrack === "1") return;
  var s = document.createElement("script");
  s.defer = true;
  // Token passed both in the documented data-cf-beacon attribute and in the query string
  // (the form Cloudflare documents for script-injected setups such as Google Tag Manager).
  s.src = "https://static.cloudflareinsights.com/beacon.min.js?token=" + encodeURIComponent(CF_TOKEN);
  s.setAttribute("data-cf-beacon", JSON.stringify({ token: CF_TOKEN }));
  document.head.appendChild(s);
})();
