# Maintenance

## Repository structure

```text
index.html, about.html, research.html, publications.html, software.html,
experience.html, insights.html, service.html, cv.html, contact.html, privacy.html
tools.html                Power & Control Calculators
instrumentation.html      Oil & Gas Instrumentation Lab: start page, simulator cards, photos, symbols
lab-sims.html             Device simulators: PIT, TIT, FIT, LIT, control valve, PLC/DCS analog input
lab-loop.html             24 VDC loop builder (guided exercises and free mode)
lab-workbench.html        Calibration, loop check and troubleshooting exercises
lab-pid-explorer.html     Educational P&ID explorer
lab-signals.html          4–20 mA calculators and troubleshooting
lab-process.html          Pressure, temperature, flow and level calculators
lab-control.html          Control valves and FOPDT + PI/PID simulator
data/
  publications.json       Curated publication list (source of publications.html)
  peer-reviews.json       Aggregate public ORCID peer-review summary (source of the service.html section)
scripts/                  ORCID tools and their unit tests (see ORCID_SYNC.md)
tests/                    Browser test suites and reference generators (see TESTING.md)
assets/
  css/main.css            All styles; light/dark theme tokens at the top
  js/main.js              Navigation, theme, tabs, external-link safety net, publication filter, lightbox
  js/charts.js            SVG charts; data in each chart's JSON block
  js/engcalc.js, tools.js Power & Control calculation library and interface
  js/instcalc.js          Instrumentation calculation library (pure functions)
  js/loopsim.js           Loop simulator model, solver, exercises and file format (pure functions)
  js/loopsim-ui.js        Loop builder SVG editor and guided mode
  js/labkit.js            Shared simulator drawings, gauge and trend chart
  js/sims.js              Device simulators interface
  js/workbench.js         Calibration, loop check and troubleshooting interface
  js/pandid.js            P&ID explorer interface
  js/lab.js               Instrumentation calculators interface
  js/analytics.js         Cloudflare Web Analytics loader (see ANALYTICS_SETUP.md)
  figures/                Figures from the author's open-access articles (WebP)
  images/                 Portrait, favicon, social card, instrument photographs
  icons/icons.svg         SVG icon sprite
```

## Editing notes

- **Header and footer** are repeated in every page. When adding a page, copy an existing page and add the
  link to the navigation of every page.
- **Publications** and **peer review** are rendered from `data/`; edit the JSON or re-fetch, then run the
  `render` commands in [ORCID_SYNC.md](ORCID_SYNC.md). Do not edit inside the generated marker blocks by hand.
- **CV:** place the PDF at `assets/cv/Mustafa_A_Kamoona_CV.pdf` and replace the placeholder in `cv.html` with
  a download link.
- **External links** carry `target="_blank" rel="noopener noreferrer"`; `main.js` also adds these to any
  external link that lacks them. Internal links open in the same tab.
- **Charts** use only values published in the cited article or its released dataset. Each chart shows a
  verification badge, a data table and its source DOI.
- **Images:** record the licence of every third-party image in [ASSET_ATTRIBUTION.md](ASSET_ATTRIBUTION.md)
  and credit it on the page.
- **Calculations** go into the pure-function libraries with tests (see [TESTING.md](TESTING.md)), never only
  into the interface code.
- **Animations** must stop when the visitor has *reduce motion* enabled and offer a pause control.

## Instrumentation Lab scope

The lab is educational. It does not implement or certify intrinsic safety, SIL, valve sizing or HART
communication, and it does not reproduce any vendor's device specifications. Keep these limitations stated on
the pages when extending it.
