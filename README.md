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
tools.html            Engineering Tools (five interactive calculators)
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
  engcalc.test.html   Browser test page for the calculator library (open via a local server)
  make_reference.py   Generates tests/reference.json with NumPy/SciPy (independent references)
.github/workflows/
  orcid-check.yml     Weekly read-only ORCID check (never commits)
assets/
  css/main.css        All styles (light/dark theme tokens at the top)
  js/main.js          Navigation, theme, tabs, external-link safety net, publication filter, lightbox
  js/charts.js        SVG charts (bar, stacked, line, donut); data in each chart's JSON block
  js/engcalc.js       Calculation library for the Engineering Tools (pure functions)
  js/tools.js         Engineering Tools user interface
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

## Engineering Tools

The calculations live in `assets/js/engcalc.js`. To re-run the numerical tests:

```bash
python tests/make_reference.py         # regenerate references (needs numpy, scipy)
python -m http.server 8000             # then open http://localhost:8000/tests/engcalc.test.html
```

## Visitor analytics (Cloudflare Web Analytics)

Inactive until configured. In Cloudflare: *Web Analytics* → *Add a site* → hostname
`mustafakamoona.github.io` → copy the `token` value from the JS snippet → paste it into `CF_TOKEN` in
`assets/js/analytics.js` and commit. The token is a public site identifier, not a secret.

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
