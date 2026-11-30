/* Privacy-friendly visitor analytics (Cloudflare Web Analytics, cookie-free).
   Inactive until a site token is pasted below. The token is a public identifier shown in
   the Cloudflare dashboard snippet (data-cf-beacon), not a secret.
   - Loads only on the live site (not on localhost or file previews).
   - Respects "Global Privacy Control" and "Do Not Track" browser signals.
   See privacy.html for what is collected. */
(function () {
  "use strict";
  var CF_TOKEN = "";   // <- paste the token from Cloudflare > Web Analytics > Manage site > JS snippet
  if (!CF_TOKEN) return;
  if (window.location.hostname !== "mustafakamoona.github.io") return;
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || window.doNotTrack === "1") return;
  var s = document.createElement("script");
  s.defer = true;
  s.src = "https://static.cloudflareinsights.com/beacon.min.js";
  s.setAttribute("data-cf-beacon", JSON.stringify({ token: CF_TOKEN }));
  document.head.appendChild(s);
})();
