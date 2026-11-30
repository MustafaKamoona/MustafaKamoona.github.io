#!/usr/bin/env python3
"""ORCID publication synchronisation for mustafakamoona.github.io.

ORCID is used to *discover* new works; data/publications.json remains the curated
source of truth. Standard library only.

Commands
  check   Compare the public ORCID record with the curated list and report.
  update  Like check, then add automatically verifiable new works to
          data/publications.json, write ambiguous ones to data/orcid-review.json,
          and re-render the HTML. Review the diff and commit it yourself.
  render  Re-render the publication list, counts and "last checked" note from
          data/publications.json (no network access).

Exit codes: 0 = nothing to do, 1 = error (e.g. ORCID unreachable),
            2 = new works found that need action (see the report).

A new ORCID work is accepted automatically only when ALL of these hold:
  * it has a DOI that is not already in the curated list or the excluded list;
  * Crossref returns metadata for that DOI with a publication year;
  * the Crossref author list contains the family name "Kamoona";
  * ORCID and Crossref agree on the type (journal article, conference paper or
    book chapter).
Everything else is held for manual review and is never published automatically.
Software, datasets and other non-publication types are ignored.
"""
import argparse
import datetime as dt
import html
import json
import os
import re
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data", "publications.json")
REVIEW = os.path.join(ROOT, "data", "orcid-review.json")
ORCID_API = "https://pub.orcid.org/v3.0/{orcid}/works"
CROSSREF_API = "https://api.crossref.org/works/{doi}"
USER_AGENT = "mustafakamoona.github.io-publication-sync/1.0 (+https://mustafakamoona.github.io/)"
AUTHOR_FAMILY = "kamoona"

# ORCID work type -> site type; Crossref type that must agree
TYPE_MAP = {
    "journal-article": ("journal", {"journal-article"}),
    "conference-paper": ("conference", {"proceedings-article"}),
    "book-chapter": ("chapter", {"book-chapter"}),
}
NON_PUBLICATION = {"software", "data-set", "data-management-plan", "physical-object", "research-tool",
                   "other", "online-resource", "website", "lecture-speech", "conference-poster",
                   "conference-abstract", "conference-presentation", "preprint", "working-paper",
                   "annotation", "review", "translation", "spin-off-company", "standards-and-policy",
                   "technical-standard", "license", "patent", "registered-copyright", "trademark",
                   "invention", "disclosure", "test", "supervised-student-publication",
                   "dissertation-thesis", "report", "edited-book", "book", "manual",
                   "newsletter-article", "magazine-article", "newspaper-article", "encyclopedia-entry",
                   "dictionary-entry", "book-review", "research-technique", "learning-object", "cartographic-material",
                   "artistic-performance", "public-speech", "data-management-plan"}
GROUPS = [("journal", "Journal Articles"), ("conference", "Conference Papers"), ("chapter", "Book Chapters")]

# Rule-based research-theme classification (first match wins), used for the overview chart.
THEMES = [
    ("acdc", "Hybrid AC/DC grids &amp; microgrids", re.compile(r"AC/DC|microgrid", re.I)),
    ("ev", "Electric vehicles", re.compile(r"vehicle|FCHEV", re.I)),
    ("pv", "Photovoltaic systems", re.compile(r"\bPV\b|photovoltaic|solar", re.I)),
]
THEME_OTHER = ("other", "Other engineering applications")


# ----------------------------------------------------------------------------- helpers
def norm_doi(value):
    """Normalise a DOI: lower-case, without resolver prefix or whitespace."""
    if not value:
        return ""
    d = value.strip().lower()
    d = re.sub(r"^(https?://)?(dx\.)?doi\.org/", "", d)
    d = re.sub(r"^doi:\s*", "", d)
    return d.strip().rstrip(".")


def theme_of(title):
    for key, _label, rx in THEMES:
        if rx.search(title):
            return key
    return THEME_OTHER[0]


def http_json(url, accept="application/json", timeout=30):
    req = urllib.request.Request(url, headers={"Accept": accept, "User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def load_db(path=DATA):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save_json(obj, path):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write("\n")


# ----------------------------------------------------------------------------- ORCID
def orcid_works(orcid, fetch=http_json):
    """Return a list of dicts {type, title, year, dois} — one per ORCID work group."""
    data = fetch(ORCID_API.format(orcid=orcid))
    works = []
    for g in data.get("group", []):
        summaries = g.get("work-summary") or []
        if not summaries:
            continue
        s = summaries[0]  # ORCID's preferred version of the grouped work
        dois = set()
        for src in [g] + summaries:
            for e in ((src.get("external-ids") or {}).get("external-id") or []):
                if (e.get("external-id-type") or "").lower() == "doi":
                    rel = (e.get("external-id-relationship") or "self").lower()
                    if rel == "self":
                        dois.add(norm_doi(e.get("external-id-value")))
        year = ((s.get("publication-date") or {}).get("year") or {}).get("value")
        title = (((s.get("title") or {}).get("title")) or {}).get("value", "")
        works.append({"type": s.get("type") or "", "title": title,
                      "year": int(year) if year and str(year).isdigit() else None,
                      "dois": sorted(d for d in dois if d)})
    return works


# ----------------------------------------------------------------------------- Crossref -> record
def _strip_tags(s):
    return re.sub(r"<[^>]+>", "", s or "").strip()


def _pages(p):
    if not p:
        return ""
    parts = [x.lstrip("0") or "0" for x in p.split("-")]
    return "–".join(parts)


def _licence(msg):
    for lic in msg.get("license", []) or []:
        url = (lic.get("URL") or "").lower()
        m = re.search(r"creativecommons\.org/licenses/([a-z-]+)/(\d\.\d)", url)
        if m:
            return "Open access · CC " + m.group(1).upper() + " " + m.group(2)
    return ""


def record_from_crossref(msg, site_type, orcid_title=""):
    """Build a site record from a Crossref 'message'. Raises ValueError if unusable."""
    title = _strip_tags((msg.get("title") or [""])[0]) or orcid_title
    dp = None
    for k in ("published-print", "published-online", "published", "issued"):
        parts = ((msg.get(k) or {}).get("date-parts") or [[None]])[0]
        if parts and parts[0]:
            dp = parts
            break
    if not title or not dp:
        raise ValueError("Crossref record lacks a title or publication date")
    year = int(dp[0])
    authors = []
    for a in msg.get("author", []) or []:
        name = " ".join(x for x in (a.get("given", ""), a.get("family", "")) if x).strip() or a.get("name", "")
        if name:
            authors.append(name)
    authors = ["Mustafa A. Kamoona" if re.fullmatch(r"Mustafa (A\.? )?Kamoona", n) else n for n in authors]
    container = html.escape(_strip_tags((msg.get("container-title") or [""])[0]))
    vol, iss = msg.get("volume"), msg.get("issue")
    pages, art = _pages(msg.get("page")), msg.get("article-number")
    if site_type == "journal":
        bits = [f"<i>{container}</i>"]
        if vol:
            bits.append(f"vol. {vol}")
        if iss:
            bits.append(f"no. {iss}")
        if pages and "–" in pages:
            bits.append(f"pp. {pages}")
        elif art or pages:
            bits.append(f"art. no. {art or pages}")
        bits.append(str(year))
        venue = ", ".join(bits)
    elif site_type == "conference":
        venue = container + (f", pp. {pages}" if pages else "")
        if str(year) not in venue:
            venue += f", {year}"
    else:
        venue = f"In <i>{container}</i>" + (f", pp. {pages}" if pages else "") + f", {year}"
    doi = msg.get("DOI", "")
    key = re.sub(r"[^a-z0-9]+", "-", norm_doi(doi))[-40:].strip("-")
    return {"key": "orcid-" + key, "type": site_type, "year": year, "title": html.escape(title, quote=False),
            "authors": [html.escape(a, quote=False) for a in authors], "venue": venue,
            "publisher": html.escape(msg.get("publisher", ""), quote=False), "doi": doi,
            "oa": _licence(msg), "links": [], "source": "orcid+crossref"}


def classify_work(work, known, excluded, fetch=http_json):
    """Return (status, payload). status in: known, ignored, excluded, accept, review."""
    otype = work["type"]
    if otype not in TYPE_MAP:
        if otype in NON_PUBLICATION:
            return "ignored", f"non-publication type '{otype}'"
        return "review", f"unrecognised ORCID type '{otype}'"
    if any(d in known for d in work["dois"]):
        return "known", None
    if any(d in excluded for d in work["dois"]):
        return "excluded", None
    if not work["dois"]:
        return "review", "no DOI in the ORCID record"
    if len(work["dois"]) > 1:
        return "review", "several DOIs in one ORCID work: " + ", ".join(work["dois"])
    doi = work["dois"][0]
    try:
        msg = fetch(CROSSREF_API.format(doi=urllib.request.quote(doi, safe="/:()._-;")))["message"]
    except (urllib.error.URLError, ValueError, KeyError, TimeoutError) as e:
        return "review", f"Crossref lookup failed for {doi}: {e}"
    site_type, crossref_ok = TYPE_MAP[otype]
    if msg.get("type") not in crossref_ok:
        return "review", f"type mismatch: ORCID '{otype}' vs Crossref '{msg.get('type')}'"
    families = [(a.get("family") or "").lower() for a in msg.get("author", []) or []]
    if AUTHOR_FAMILY not in families:
        return "review", f"Crossref author list for {doi} does not include Kamoona"
    try:
        return "accept", record_from_crossref(msg, site_type, work["title"])
    except ValueError as e:
        return "review", f"{doi}: {e}"


def compare(db, works, fetch=http_json):
    known = {norm_doi(p["doi"]) for p in db["publications"]}
    excluded = {norm_doi(e["doi"]) for e in db.get("excluded", [])}
    result = {"known": [], "ignored": [], "excluded": [], "accept": [], "review": []}
    seen = set()
    for w in works:
        status, payload = classify_work(w, known | seen, excluded, fetch)
        if status == "accept":
            seen.add(norm_doi(payload["doi"]))
        result[status].append({"work": w, "detail": payload})
    return result


# ----------------------------------------------------------------------------- rendering
def _ext(href, inner, cls):
    return (f'<a class="{cls}" href="{html.escape(href, quote=True)}" target="_blank" '
            f'rel="noopener noreferrer">{inner}</a>')


def _icon(name):
    return (f'<svg class="icon" aria-hidden="true" focusable="false">'
            f'<use href="assets/icons/icons.svg#i-{name}"></use></svg>')


def render_pub(p):
    chips = [_ext("https://doi.org/" + p["doi"], _icon("link") + "DOI " + p["doi"], "chip")]
    for l in p.get("links", []):
        chips.append(_ext(l["url"], _icon(l.get("icon", "external")) + l["label"], "chip"))
    oa = f'<span class="chip oa" title="Licence as stated by the publisher">{p["oa"]}</span>' if p.get("oa") else ""
    authors = ", ".join(f'<span class="me">{a}</span>' if a == "Mustafa A. Kamoona" else a for a in p["authors"])
    return (f'<article class="pub" data-type="{p["type"]}" data-pubyear="{p["year"]}" data-theme="{theme_of(p["title"])}" id="{p["key"]}">\n'
            f'  <div class="yr">{p["year"]}</div>\n  <div>\n'
            f'    <h3>{p["title"]}</h3>\n    <p class="authors">{authors}</p>\n'
            f'    <p class="venue">{p["venue"]} · {p["publisher"]}</p>\n'
            f'    <div class="links">{"".join(chips)}{oa}</div>\n  </div>\n</article>')


def render_list(pubs):
    counts = {t: sum(1 for p in pubs if p["type"] == t) for t, _ in GROUPS}
    seg = f'<button type="button" data-filter="all" aria-pressed="true">All<span class="count">{len(pubs)}</span></button>'
    seg += "".join(f'<button type="button" data-filter="{t}" aria-pressed="false">{lbl}<span class="count">{counts[t]}</span></button>'
                   for t, lbl in GROUPS)
    out = [f'<div class="pub-tools">\n    <div class="seg" role="group" aria-label="Filter by publication type">{seg}</div>\n'
           '    <label class="sr-only" for="pub-search">Search publications</label>\n'
           '    <input class="search" id="pub-search" type="search" placeholder="Search title, venue, co-author…" autocomplete="off">\n  </div>\n'
           '  <div id="pub-list">']
    for t, lbl in GROUPS:
        items = sorted((p for p in pubs if p["type"] == t), key=lambda x: -x["year"])
        if not items:
            continue
        out.append(f'<section class="pub-group" aria-labelledby="g-{t}"><h2 id="g-{t}">{lbl} <span class="tag">{counts[t]}</span></h2>')
        out.extend(render_pub(p) for p in items)
        out.append("</section>")
    out.append("  </div>")
    return "\n".join(out), counts


def _replace_block(text, name, new):
    rx = re.compile(r"(<!-- %s:START -->)(.*?)(<!-- %s:END -->)" % (name, name), re.S)
    if not rx.search(text):
        raise RuntimeError(f"marker {name} not found")
    return rx.sub(lambda m: m.group(1) + "\n" + new + "\n" + m.group(3), text, count=1)


def fmt_date(iso):
    d = dt.date.fromisoformat(iso)
    return f"{d.day} {d.strftime('%B')} {d.year}"


def render(db, extra=None, note=None, root=ROOT):
    pubs = list(db["publications"]) + list(extra or [])
    listing, counts = render_list(pubs)
    if note is None:
        note = (f'Publication list last checked against the public <a href="https://orcid.org/{db["orcid"]}" '
                f'target="_blank" rel="noopener noreferrer">ORCID record</a> on '
                f'<time datetime="{db["last_checked"]}">{fmt_date(db["last_checked"])}</time>.')
    path = os.path.join(root, "publications.html")
    with open(path, encoding="utf-8") as f:
        t = f.read()
    t = _replace_block(t, "PUBLIST", listing)
    t = _replace_block(t, "PUBUPDATED", note)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(t)
    for name in ("index.html", "cv.html"):
        p = os.path.join(root, name)
        with open(p, encoding="utf-8") as f:
            t = f.read()
        for k, v in counts.items():
            t = re.sub(r'(data-pubcount="%s">)\d+(<)' % k, r"\g<1>%d\2" % v, t)
        with open(p, "w", encoding="utf-8", newline="\n") as f:
            f.write(t)
    return counts


# ----------------------------------------------------------------------------- reporting
def report_md(res):
    lines = ["## ORCID publication check", ""]
    lines.append(f"- Already on the website: **{len(res['known'])}**")
    lines.append(f"- Ignored (software, datasets, other non-publications): **{len(res['ignored'])}**")
    lines.append(f"- Excluded on purpose: **{len(res['excluded'])}**")
    lines.append(f"- New, verifiable automatically: **{len(res['accept'])}**")
    lines.append(f"- New, needs manual review: **{len(res['review'])}**")
    if res["accept"]:
        lines += ["", "### New works ready to add", ""]
        for r in res["accept"]:
            d = r["detail"]
            lines.append(f"- {html.unescape(d['title'])} ({d['year']}, {d['type']}) — https://doi.org/{d['doi']}")
    if res["review"]:
        lines += ["", "### Needs manual review (not published automatically)", ""]
        for r in res["review"]:
            w = r["work"]
            lines.append(f"- {w['title'] or '(untitled)'} [{w['type']}] — {r['detail']}")
    if res["accept"] or res["review"]:
        lines += ["", "To add them: run `python scripts/orcid_sync.py update` locally, review the diff, and commit."]
    return "\n".join(lines) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=["check", "update", "render"])
    ap.add_argument("--summary", help="append a Markdown report to this file (e.g. $GITHUB_STEP_SUMMARY)")
    ap.add_argument("--today", help=argparse.SUPPRESS)
    args = ap.parse_args(argv)
    db = load_db()
    if args.command == "render":
        counts = render(db)
        print("rendered", counts)
        return 0
    try:
        works = orcid_works(db["orcid"])
    except Exception as e:  # network or API failure: report, change nothing
        msg = f"ERROR: could not read the ORCID record: {e}"
        print(msg, file=sys.stderr)
        if args.summary:
            with open(args.summary, "a", encoding="utf-8") as f:
                f.write("## ORCID publication check\n\n" + msg + "\n")
        return 1
    res = compare(db, works)
    rep = report_md(res)
    print(rep)
    if args.summary:
        with open(args.summary, "a", encoding="utf-8") as f:
            f.write(rep)
    if args.command == "update":
        db["publications"].extend(r["detail"] for r in res["accept"])
        db["last_checked"] = args.today or dt.date.today().isoformat()
        save_json(db, DATA)
        review = [{"title": r["work"]["title"], "type": r["work"]["type"], "dois": r["work"]["dois"], "reason": r["detail"]}
                  for r in res["review"]]
        if review:
            save_json({"generated": db["last_checked"], "items": review}, REVIEW)
        elif os.path.exists(REVIEW):
            os.remove(REVIEW)
        render(db)
        print(f"added {len(res['accept'])} work(s); {len(review)} held for review")
        return 0
    return 2 if (res["accept"] or res["review"]) else 0


if __name__ == "__main__":
    sys.exit(main())
