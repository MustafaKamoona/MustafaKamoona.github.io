# Visitor analytics (Cloudflare Web Analytics)

**Status: inactive.** Every public page loads `assets/js/analytics.js`, which does nothing until a site
token is configured.

## Behaviour when enabled

- Cookie-free Cloudflare Web Analytics beacon; page views only.
- Loads only on `mustafakamoona.github.io` (not on localhost or file previews).
- Respects Global Privacy Control and Do Not Track browser signals.
- No custom events: nothing typed into the calculators or simulators is sent. Tool popularity is visible as
  page views of each tool page (`tools.html`, `lab-*.html`).
- The privacy notice is `privacy.html`.

## Enabling it

1. Sign in at <https://dash.cloudflare.com> and open **Analytics & Logs → Web Analytics → Add a site**.
2. Enter the hostname `mustafakamoona.github.io`. No DNS change or hosting move is needed.
3. Cloudflare shows a JavaScript snippet containing `data-cf-beacon='{"token": "…"}'`. Copy only the token value.
4. Set `CF_TOKEN` in `assets/js/analytics.js` to that value, commit and push. The token is a public site
   identifier, not a secret.
5. Visit the live site in a normal browser window (privacy signals switch the beacon off) and confirm that the
   visit appears in the Web Analytics dashboard after a few minutes.

Treat analytics as operational only after step 5 has been confirmed.
