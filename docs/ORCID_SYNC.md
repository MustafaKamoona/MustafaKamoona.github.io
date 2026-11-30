# ORCID synchronisation

Two scripts read the public ORCID record [0000-0002-2873-6218](https://orcid.org/0000-0002-2873-6218).
Both use the Python standard library only and need no credentials (ORCID public API v3.0).

## Publications: `scripts/orcid_sync.py`

`data/publications.json` is the curated list and the source of truth for `publications.html`.
ORCID is used to *discover* new works.

```bash
python scripts/orcid_sync.py check    # compare ORCID with the website (read-only)
python scripts/orcid_sync.py update   # add verifiable new works, re-render the HTML
python scripts/orcid_sync.py render   # re-render publications.html and counts after a manual edit
```

A new ORCID work is added automatically only if:

- it has a DOI and Crossref returns metadata for it;
- the Crossref author list includes Kamoona;
- ORCID and Crossref agree on the type (journal article, conference paper or book chapter).

Anything else goes to `data/orcid-review.json` for manual review and is not published. Software and
datasets are ignored. After `update`, review the diff before committing. To link code or data to a paper,
add entries to its `links` list in the JSON and run `render`.

Do not edit between the `PUBLIST` markers in `publications.html` by hand.

### Weekly check

`.github/workflows/orcid-check.yml` runs every Monday (and on demand from the Actions tab). It runs the
unit tests and `orcid_sync.py check`. It only reads ORCID: it never commits or deploys. If ORCID lists works
that are not on the site, the run fails and the job summary lists them.

## Peer review: `scripts/orcid_reviews.py`

```bash
python scripts/orcid_reviews.py fetch    # read ORCID peer reviews, write data/peer-reviews.json
python scripts/orcid_reviews.py render   # write the summary into service.html (no network)
```

- ISSNs are resolved to journal titles with OpenAlex (print and online ISSNs of one journal are merged),
  with the Crossref journal title preferred when available.
- Only aggregate metadata is stored: journal, publisher, year, record source and counts. Manuscript titles,
  identifiers, recommendations and review content are never stored or published.
- **Records** are ORCID peer-review records, not unique manuscripts: one manuscript can produce several
  records (revision rounds), and the same review can be deposited by both the publisher and Web of Science.
- **Conservative count**: for each journal and year, publisher-sourced and Web of Science-sourced records are
  not added together; the larger of the two is used.

The rendered section sits between `<!-- PEERREVIEW:START -->` and `<!-- PEERREVIEW:END -->` in
`service.html`. Run `fetch`, review the change in `data/peer-reviews.json`, then `render`.

## Unit tests

```bash
python -m unittest discover -s scripts -p "test_*.py" -v
```
