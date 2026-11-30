# MustafaKamoona.github.io

Source of the personal website of **Mustafa A. Kamoona**, published with GitHub Pages at
<https://mustafakamoona.github.io/>.

Plain static HTML, CSS and JavaScript. There is no build step and no framework, and the site deploys directly from the `main` branch.

## Structure

```text
index.html            Home
about.html            Biography, education
research.html         Research interests, selected figures, verified result charts
publications.html     Journal articles, conference papers, book chapters (with filter/search)
software.html         Research project -> publication -> software -> dataset
experience.html       Professional engineering background
insights.html         Engineering explainers (add new articles here)
service.html          Peer review, membership, collaborations
cv.html               CV (placeholder until a PDF is added)
contact.html          Email and research profiles
assets/
  css/main.css        All styles (light/dark theme tokens at the top)
  js/main.js          Navigation, theme toggle, external-link safety net, publication filter, figure lightbox
  js/charts.js        Small SVG chart renderer; data lives in each chart's JSON block
  figures/            Figures from the author's open-access journal articles (WebP)
  images/             Portrait, favicon, social card
  icons/icons.svg     SVG icon sprite
author1.jpg           Original portrait (optimised copies are in assets/images/)
```

## Editing notes

- **Header and footer** are repeated in every page. When adding a page, copy an existing one and add the link to the `<nav>` in all pages.
- **Add a publication:** copy an `<article class="pub">` block in `publications.html` and set `data-type` to `journal`, `conference` or `chapter`. List only published works with a DOI.
- **Add a CV:** place the PDF at `assets/cv/Mustafa_A_Kamoona_CV.pdf` and replace the placeholder in `cv.html` with a download link.
- **External links** should carry `target="_blank" rel="noopener noreferrer"`. `main.js` also adds these automatically to any external link that lacks them.
- **Charts** must use values published in the cited article. Each chart keeps a data table and a DOI link.

## Figures and licences

The figures in `assets/figures/` are reproduced unmodified from the author's open-access articles, with attribution and DOI in each caption:

| File | Source | Licence |
| --- | --- | --- |
| `access-2026-fig1-*`, `access-2026-fig2-*` | IEEE Access, doi:10.1109/ACCESS.2026.3707637 | CC BY 4.0 |
| `eng-2026-fig4-*`, `eng-2026-fig8-*` | Eng (MDPI), doi:10.3390/eng7040147 | CC BY 4.0 |
| `epsr-2026-fig1-*`, `epsr-2026-fig3-*` | Electric Power Systems Research, doi:10.1016/j.epsr.2026.113273 | CC BY |
| `rie-2026-fig3-*` | Results in Engineering, doi:10.1016/j.rineng.2026.113217 | CC BY-NC-ND (unmodified, non-commercial) |

Brand icons come from [Simple Icons](https://simpleicons.org) (CC0); the trademarks belong to their owners.

&copy; Mustafa A. Kamoona. All rights reserved unless stated otherwise.
