# MustafaKamoona.github.io

Source of the personal website of **Mustafa A. Kamoona**, published with GitHub Pages at
<https://mustafakamoona.github.io/>.

Plain static HTML, CSS and JavaScript. There is no framework and no build step for deployment: GitHub Pages serves the `main` branch directly.

## Structure

```text
index.html            Home
about.html            Biography, education
research.html         Research interests, figure explorer, result charts, method comparisons
publications.html     Publication list (rendered from data/publications.json), filter/search, overview charts
software.html         Research project -> publication -> software -> dataset
experience.html       Professional engineering background
insights.html         Engineering explainers and comparison tables
tools.html            Engineering Tools: Power & Control Calculators (five calculators)
instrumentation.html  Oil & Gas Instrumentation Lab: overview, ISA-5.1 tags and symbols
lab-signals.html      4–20 mA scaling, loop voltage budget, resistor conversion, NE43 diagnostics, troubleshooting
lab-loop.html         Interactive 24 VDC two-wire loop simulator (build, wire, solve, save/export)
lab-process.html      Pressure, temperature (Pt100/Pt1000), DP flow and hydrostatic level tools
lab-control.html      Control valve command/characteristics and FOPDT + PI/PID simulator
service.html          Peer review, membership, collaborations
cv.html               CV (placeholder until a PDF is added)
contact.html          Email, research profiles, social link
privacy.html          Privacy information (no cookies; optional cookie-free analytics)
data/
  publications.json   Curated publication database (source of truth for publications.html)
scripts/
  orcid_sync.py       ORCID comparison / update / render tool (Python standard library only)
  test_orcid_sync.py  Offline unit tests for the sync logic
tests/
  engcalc.test.html   Browser tests for the power & control calculators
  make_reference.py   Generates tests/reference.json with NumPy/SciPy (independent references)
  instcalc.test.html  Browser tests for the instrumentation library and the loop simulator
  make_inst_reference.py  Generates tests/inst_reference.json (independent references)
.github/workflows/
  orcid-check.yml     Weekly read-only ORCID check (never commits)
assets/
  css/main.css        All styles (light/dark theme tokens at the top)
  js/main.js          Navigation, theme, tabs, external-link safety net, publication filter, lightbox
  js/charts.js        SVG charts (bar, stacked, line, donut); data in each chart's JSON block
  js/engcalc.js       Calculation library for the Engineering Tools (pure functions)
  js/tools.js         Engineering Tools user interface
  js/instcalc.js      Instrumentation calculation library (pure functions)
  js/lab.js           Instrumentation Lab forms and visualisations
  js/loopsim.js       Loop simulator model, solver and JSON file format (pure functions)
  js/loopsim-ui.js    Loop simulator SVG editor
  js/analytics.js     Cloudflare Web Analytics loader (inactive until a token is added)
  figures/            Figures from the author's open-access journal articles (WebP)
  images/             Portrait, favicon, social card
  icons/icons.svg     SVG icon sprite
author1.jpg           Original portrait (optimised copies are in assets/images/)
```

## Publications and ORCID

`data/publications.json` is the curated list; ORCID is used to *discover* new works.

```bash
python scripts/orcid_sync.py check    # compare ORCID with the website (read-only)
python scripts/orcid_sync.py update   # add verifiable new works, re-render the HTML
python scripts/orcid_sync.py render   # re-render publications.html and counts after a manual edit
```

A new ORCID work is added automatically only if it has a DOI, Crossref returns metadata for it, the
Crossref author list includes Kamoona, and ORCID and Crossref agree on the type (journal article,
conference paper or book chapter). Anything else goes to `data/orcid-review.json` for manual review and
is not published. Software and datasets are ignored. After `update`, review the diff and commit it
yourself. To link code or data to a new paper, add entries to its `links` list in the JSON and run `render`.

The workflow `.github/workflows/orcid-check.yml` runs every Monday, and can also be started by hand
(Actions → *ORCID publication check* → *Run workflow*). It only reads ORCID: it never commits or deploys.
If ORCID lists works that are not on the site, the run fails, GitHub notifies you, and the job summary lists them.

## Engineering Tools and Instrumentation Lab

Calculations live in pure-function libraries (`engcalc.js`, `instcalc.js`, `loopsim.js`), separate from the user
interface. To re-run the numerical tests:

```bash
python tests/make_reference.py         # power & control references (needs numpy, scipy)
python tests/make_inst_reference.py    # instrumentation references
python -m http.server 8000             # then open in a browser:
#   http://localhost:8000/tests/engcalc.test.html
#   http://localhost:8000/tests/instcalc.test.html
```

The loop simulator solves a single DC series loop (one supply, at most one two-wire transmitter) and reports
unsupported topologies instead of approximating them. It is educational and does not certify intrinsic safety.
Circuit files use the format `mk-instrument-loop` v1 and are validated strictly on import.

## Visitor analytics (Cloudflare Web Analytics)

**Status: inactive until you add a token.** Every public page already loads `assets/js/analytics.js`.

1. Create a free Cloudflare account (or sign in) at <https://dash.cloudflare.com>.
2. Open **Analytics & Logs → Web Analytics** and choose **Add a site**.
3. Enter the hostname `mustafakamoona.github.io` (no DNS change and no hosting move are needed).
4. Cloudflare shows a JavaScript snippet containing `data-cf-beacon='{"token": "…"}'`. Copy only the token value.
5. Paste it into `CF_TOKEN` in `assets/js/analytics.js`, then commit and push. The token is a public site identifier, not a secret.
6. Visit the live site in a normal browser window (privacy signals such as Global Privacy Control or Do Not Track
   switch the beacon off). Within a few minutes the Web Analytics dashboard should show the visit.

The private dashboard reports visits, page views, top pages, referrers, countries and browsers. Tool popularity is
visible per page (`tools.html`, `lab-signals.html`, `lab-loop.html`, `lab-process.html`, `lab-control.html`).
Cloudflare Web Analytics does not offer custom events, and nothing typed into the tools is sent.

## Editing notes

- **Header and footer** are repeated in every page. When adding a page, copy an existing one and add the link to the `<nav>` in all pages.
- **Publications**: edit `data/publications.json`, then run `python scripts/orcid_sync.py render`. Do not edit between the `PUBLIST` markers in `publications.html` by hand.
- **Add a CV:** place the PDF at `assets/cv/Mustafa_A_Kamoona_CV.pdf` and replace the placeholder in `cv.html` with a download link.
- **External links** should carry `target="_blank" rel="noopener noreferrer"`. `main.js` also adds these automatically to any external link that lacks them.
- **Charts** must use values published in the cited article or its released dataset. Each chart shows a verification badge, a data table and its source DOI.

## Figures and licences

The figures in `assets/figures/` are reproduced unmodified from the author's open-access articles, with attribution and DOI in each caption. Multi-panel figures are shown as their original sub-panels.

| Files | Source | Licence |
| --- | --- | --- |
| `access-2026-*` (Figs. 1, 2, 13) | IEEE Access, doi:10.1109/ACCESS.2026.3707637 | CC BY 4.0 |
| `eng-2026-*` (Figs. 1–4, 8) | Eng (MDPI), doi:10.3390/eng7040147 | CC BY 4.0 |
| `epsr-2026-*` (Figs. 1, 3, 5, 8) | Electric Power Systems Research, doi:10.1016/j.epsr.2026.113273 | CC BY |
| `rie-2026-*` (Figs. 3, 5, 13, 14) | Results in Engineering, doi:10.1016/j.rineng.2026.113217 | CC BY-NC-ND (unmodified, non-commercial) |

Brand icons come from [Simple Icons](https://simpleicons.org) (CC0); the trademarks belong to their owners.

&copy; Mustafa A. Kamoona. All rights reserved unless stated otherwise.
