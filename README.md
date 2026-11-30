# Mustafa A. Kamoona — Engineering & Research Website

[![Website](https://img.shields.io/badge/website-mustafakamoona.github.io-0b6e6e)](https://mustafakamoona.github.io/)
[![pages-build-deployment](https://github.com/MustafaKamoona/MustafaKamoona.github.io/actions/workflows/pages/pages-build-deployment/badge.svg)](https://github.com/MustafaKamoona/MustafaKamoona.github.io/actions/workflows/pages/pages-build-deployment)
[![ORCID](https://img.shields.io/badge/ORCID-0000--0002--2873--6218-a6ce39?logo=orcid&logoColor=white)](https://orcid.org/0000-0002-2873-6218)
![Static site](https://img.shields.io/badge/stack-HTML%20%C2%B7%20CSS%20%C2%B7%20JavaScript-555)

Source code of the personal website of **Mustafa A. Kamoona**, electrical engineer and Ph.D. researcher at
Universidad de Sevilla. The site presents research on hybrid AC/DC distribution networks, power electronics,
digital twins and intelligent control, a curated
publication list, open-source software and datasets, professional engineering experience, and a set of
interactive engineering tools.

**Live site:** <https://mustafakamoona.github.io/>

## Features

- **Research portfolio** — research areas, an explorer for figures from open-access articles, and result charts
  that use only values published in the cited articles, each with its source DOI.
- **Publications** — curated list with search and filters, kept in step with the public ORCID record.
- **Software & datasets** — links from research projects to their publications, code and data.
- **Experience and service** — professional engineering background, IEEE membership, collaborations, and a
  peer-review summary built from public ORCID records (aggregate counts per journal and year only).
- **Light and dark themes**, keyboard navigation, responsive layouts and reduced-motion support.

## Power & Control Tools

Browser-based calculators for balanced three-phase power, per-unit conversion, AC/DC voltage compliance,
converter power and current, and PI controller analysis with a tuning assistant.

## Oil & Gas Instrumentation Lab

An educational lab for field instrumentation and 4–20 mA loops:

- **Device simulators** — pressure (PIT), temperature with Pt100 per IEC 60751 (TIT), DP flow with and without
  square-root extraction (FIT), hydrostatic level with density effects (LIT), a control valve with positioner
  (first-order response, dead band, fail-open/fail-closed) and a PLC/DCS analog input (ADC counts, scaling,
  NAMUR NE43 alarms). Each simulator has fault injection, a live gauge and a trend.
- **24 VDC loop builder** — wire a two-wire loop on screen in guided exercises or free mode. Each exercise is
  checked against the circuit actually built, using a DC loop solver.
- **Calibration & troubleshooting workbench** — five-point calibration assessment with tolerance and as-found
  simulation, loop-check practice from field to DCS, and multiple-choice diagnosis cases.
- **P&ID explorer** — an illustrative separator P&ID with selectable ISA-5.1 instrument tags.
- **Calculators** — 4–20 mA scaling, loop voltage budget, NE43 diagnostics, pressure, temperature, flow and level
  conversions, control-valve characteristics and an FOPDT process with PI/PID control.

## Technologies

Plain HTML, CSS and JavaScript with inline SVG graphics; no framework and no runtime dependencies. Hosted on
GitHub Pages. Calculations are kept in pure-function libraries and tested in the browser against reference
values generated independently with Python (NumPy/SciPy). Python standard-library scripts read the public ORCID
API, and a weekly GitHub Actions workflow checks the publication list against ORCID.

## Limitations

The engineering tools are for education and preliminary estimates. They are not a substitute for vendor data,
applicable standards or a qualified engineer's review. The Instrumentation Lab does not assess intrinsic safety
or SIL, does not size valves, does not simulate HART communication and does not reproduce any manufacturer's
specifications. The loop builder solves a single DC series loop and reports unsupported circuits instead of
approximating them. Peer-review figures are counts of public ORCID records, which are not the same as unique
manuscripts.

## Author profiles

[ORCID](https://orcid.org/0000-0002-2873-6218) ·
[GitHub](https://github.com/MustafaKamoona) ·
[Scopus](https://www.scopus.com/authid/detail.uri?authorId=58074007400) ·
[IEEE Xplore](https://ieeexplore.ieee.org/author/559897141330748) ·
[OpenAlex](https://openalex.org/A5130604963) ·
[Semantic Scholar](https://www.semanticscholar.org/author/Mustafa-A.-Kamoona/2283156326)

## Documentation

| Document | Contents |
| --- | --- |
| [docs/MAINTENANCE.md](docs/MAINTENANCE.md) | Repository structure and editing conventions |
| [docs/ORCID_SYNC.md](docs/ORCID_SYNC.md) | Publication and peer-review synchronisation with ORCID |
| [docs/TESTING.md](docs/TESTING.md) | Test suites and checks |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Publishing with GitHub Pages |
| [docs/ANALYTICS_SETUP.md](docs/ANALYTICS_SETUP.md) | Optional privacy-friendly visitor analytics |
| [docs/ASSET_ATTRIBUTION.md](docs/ASSET_ATTRIBUTION.md) | Licences of photographs, figures and icons |

## License and attribution

&copy; Mustafa A. Kamoona. All rights reserved unless stated otherwise.

Third-party material keeps its own licence: instrument photographs from Wikimedia Commons (CC BY-SA / CC BY),
figures from the author's open-access articles (CC BY or CC BY-NC-ND, reproduced unmodified) and brand icons from
Simple Icons (CC0). Full details are in [docs/ASSET_ATTRIBUTION.md](docs/ASSET_ATTRIBUTION.md).
