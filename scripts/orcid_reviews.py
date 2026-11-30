#!/usr/bin/env python3
"""Peer-review summary from the public ORCID record (standard library only).

Reads the PUBLIC peer-review section of ORCID 0000-0002-2873-6218, resolves ISSNs to journal
titles with OpenAlex (print and online ISSNs of one journal are merged), and writes an
aggregate summary to data/peer-reviews.json. Only aggregate, non-confidential metadata is kept:
journal title, publisher/convening organisation, completion year, record source and counts.
Manuscript titles, identifiers and review content are never stored or published.

Counting rules (shown on the website):
  * records      = number of public ORCID peer-review records (one review round may be one record;
                   revisions of the same manuscript can produce several records);
  * lowerBound   = for each journal and year, records from publisher sources and from
                   Web of Science sources are not added together; the larger of the two is used,
                   because the same review may have been deposited by both.

Commands:
  fetch    query ORCID/OpenAlex and write data/peer-reviews.json
  render   write the summary into service.html between the PEERREVIEW markers (no network)
"""
import argparse
import collections
import datetime as dt
import html
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data", "peer-reviews.json")
ORCID = "0000-0002-2873-6218"
UA = {"Accept": "application/json", "User-Agent": "mustafakamoona.github.io-peer-review-summary/1.0 (+https://mustafakamoona.github.io/)"}
WOS = re.compile(r"web of science|publons|clarivate", re.I)


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def journal_for(issn, cache):
    if issn in cache:
        return cache[issn]
    out = {"title": None, "issnL": issn, "publisher": None}
    try:                                   # OpenAlex: links print and online ISSNs (issn_l) and gives the publisher
        m = get("https://api.openalex.org/sources/issn:" + issn)
        out.update(title=m.get("display_name"), issnL=m.get("issn_l") or issn, publisher=m.get("host_organization_name"))
    except Exception:
        pass
    try:                                   # Crossref title preferred when the ISSN is registered there
        c = get("https://api.crossref.org/journals/" + issn)["message"]
        if c.get("title"):
            out["title"] = c["title"]
        if not out["publisher"] and c.get("publisher"):
            out["publisher"] = c["publisher"]
    except Exception:
        pass
    if out["title"] and "/" in out["title"]:
        out["title"] = out["title"].split("/")[0].strip()
    cache[issn] = out
    return cache[issn]


def aggregate(raw, journals):
    """raw: ORCID /peer-reviews JSON; journals: {issn: {title, issnL, publisher}}"""
    recs = []
    for g in raw.get("group", []):
        for pg in g.get("peer-review-group", []):
            for s in pg.get("peer-review-summary", []):
                gid = (s.get("review-group-id") or "")
                issn = gid.split(":", 1)[1] if gid.lower().startswith("issn:") else None
                j = journals.get(issn) if issn else None
                year = ((s.get("completion-date") or {}).get("year") or {}).get("value")
                src = (((s.get("source") or {}).get("source-name") or {}).get("value") or "").strip()
                src_org = ((s.get("convening-organization") or {}).get("name") or "").strip()
                recs.append({"journal": (j or {}).get("title") or (gid or "Unspecified venue"), "key": (j or {}).get("issnL") or gid,
                             # Web of Science deposits name Clarivate as convening organisation; use the journal publisher instead
                             "org": ((j or {}).get("publisher") or src_org) if WOS.search(src) else src_org,
                             "year": int(year) if year and str(year).isdigit() else None,
                             "wos": bool(WOS.search(src)), "role": s.get("reviewer-role"), "type": s.get("review-type")})
    by_j = collections.OrderedDict()
    for r in recs:
        e = by_j.setdefault(r["key"], {"journal": r["journal"], "org": r["org"], "records": 0, "years": set(), "pub": collections.Counter(), "wos": collections.Counter()})
        e["records"] += 1
        if r["year"]:
            e["years"].add(r["year"])
        (e["wos"] if r["wos"] else e["pub"])[r["year"]] += 1
        if not r["wos"] and r["org"]:
            e["org"] = r["org"]
    lower = 0
    per_year = collections.Counter(); per_year_lb = collections.Counter()
    journals_out = []
    for k, e in by_j.items():
        lb = 0
        for y in set(e["pub"]) | set(e["wos"]):
            n = max(e["pub"][y], e["wos"][y]); lb += n; per_year_lb[y] += n
        for y, n in list(e["pub"].items()) + list(e["wos"].items()):
            per_year[y] += n
        lower += lb
        journals_out.append({"journal": e["journal"], "organisation": e["org"], "records": e["records"], "lowerBound": lb,
                             "years": sorted(e["years"])})
    journals_out.sort(key=lambda x: (-x["records"], x["journal"]))
    years = sorted(y for y in per_year if y)
    return {
        "orcid": ORCID, "retrieved": dt.date.today().isoformat(),
        "records": len(recs), "lowerBound": lower, "journals": len(journals_out),
        "yearRange": [years[0], years[-1]] if years else None,
        "perYear": [{"year": y, "records": per_year[y], "lowerBound": per_year_lb[y]} for y in years],
        "roles": dict(collections.Counter((r["role"] or "unspecified") for r in recs)),
        "types": dict(collections.Counter((r["type"] or "unspecified") for r in recs)),
        "sources": {"publisher": sum(1 for r in recs if not r["wos"]), "webOfScience": sum(1 for r in recs if r["wos"])},
        "byJournal": journals_out,
    }


def fetch():
    raw = get("https://pub.orcid.org/v3.0/%s/peer-reviews" % ORCID)
    cache = {}
    issns = set()
    for g in raw.get("group", []):
        for pg in g.get("peer-review-group", []):
            for s in pg.get("peer-review-summary", []):
                gid = s.get("review-group-id") or ""
                if gid.lower().startswith("issn:"):
                    issns.add(gid.split(":", 1)[1])
    for i in sorted(issns):
        journal_for(i, cache)
    out = aggregate(raw, cache)
    with open(DATA, "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, ensure_ascii=False, indent=2); f.write("\n")
    return out


def render(root=ROOT):
    d = json.load(open(os.path.join(root, "data", "peer-reviews.json"), encoding="utf-8"))
    e = lambda s: html.escape(str(s), quote=False)
    y0, y1 = d["yearRange"] or ("", "")
    spec = {"type": "bar", "unit": "records", "decimals": 0, "categories": [str(p["year"]) for p in d["perYear"]],
            "series": [{"name": "ORCID review records", "slot": 1, "values": [p["records"] for p in d["perYear"]]},
                       {"name": "Conservative count", "slot": 2, "values": [p["lowerBound"] for p in d["perYear"]]}]}
    rows = "".join(
        f'<tr><th scope="row">{e(j["journal"])}</th><td>{e(j["organisation"])}</td><td class="num">{j["records"]}</td>'
        f'<td class="num">{j["lowerBound"]}</td><td>{e(", ".join(str(y) for y in j["years"]))}</td></tr>' for j in d["byJournal"])
    table_rows = "".join(f'<tr><td>{p["year"]}</td><td class="num">{p["records"]}</td><td class="num">{p["lowerBound"]}</td></tr>' for p in d["perYear"])
    block = f"""<div class="facts pr-facts" role="list" aria-label="Peer-review summary">
  <div class="fact" role="listitem"><b>{d["records"]}</b><span>public review records</span><small>ORCID peer-review section</small></div>
  <div class="fact" role="listitem"><b>≥ {d["lowerBound"]}</b><span>reviews, conservative count</span><small>possible cross-source duplicates excluded</small></div>
  <div class="fact" role="listitem"><b>{d["journals"]}</b><span>journals</span><small>print/online ISSNs merged</small></div>
  <div class="fact" role="listitem"><b>{y0}–{y1}</b><span>years with records</span><small>completion year</small></div>
</div>
<div class="grid c2 pr-grid">
  <div class="chart-card">
    <h3 id="pr-year-t">Review records per year</h3>
    <p class="sub">Public ORCID review records by completion year, with the conservative count.</p>
    <div class="legend"><span><i style="background:var(--series-1)"></i>ORCID review records</span><span><i style="background:var(--series-2)"></i>Conservative count</span></div>
    <div class="chart" data-chart data-label="Peer-review records per year" aria-describedby="pr-year-t"><script type="application/json">{json.dumps(spec)}</script></div>
    <details><summary>Data table</summary><div class="table-wrap"><table class="data"><thead><tr><th>Year</th><th class="num">Records</th><th class="num">Conservative</th></tr></thead><tbody>{table_rows}</tbody></table></div></details>
  </div>
  <div class="card pr-method">
    <h3>How these numbers are counted</h3>
    <ul>
      <li>A <b>record</b> is one entry in the peer-review section of my ORCID profile, deposited by the publisher or by Web of Science. A revised manuscript can produce a further record, so records are <b>not</b> the number of distinct papers reviewed.</li>
      <li>The <b>conservative count</b> does not add publisher and Web of Science records for the same journal and year, because one review may be listed by both.</li>
      <li>Only journal names, years and counts are shown. Manuscript titles, identifiers, recommendations and review content are confidential and are not published.</li>
      <li>Source: public ORCID record, retrieved {e(d["retrieved"])}; journal titles resolved from ISSNs with OpenAlex.</li>
    </ul>
    <a class="btn" href="https://orcid.org/{ORCID}" target="_blank" rel="noopener noreferrer">Verify on ORCID</a>
  </div>
</div>
<h3 class="pr-h">Journals</h3>
<div class="table-wrap"><table class="compare pr-table">
  <thead><tr><th scope="col">Journal</th><th scope="col">Organisation</th><th scope="col">Records</th><th scope="col">Conservative</th><th scope="col">Years</th></tr></thead>
  <tbody>{rows}</tbody>
</table></div>"""
    path = os.path.join(root, "service.html")
    t = open(path, encoding="utf-8").read()
    rx = re.compile(r"(<!-- PEERREVIEW:START -->)(.*?)(<!-- PEERREVIEW:END -->)", re.S)
    if not rx.search(t):
        raise RuntimeError("PEERREVIEW markers not found in service.html")
    t = rx.sub(lambda m: m.group(1) + "\n" + block + "\n" + m.group(3), t, count=1)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(t)
    return d


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=["fetch", "render"])
    a = ap.parse_args(argv)
    if a.command == "fetch":
        d = fetch()
        print("records", d["records"], "conservative", d["lowerBound"], "journals", d["journals"], "years", d["yearRange"])
    else:
        d = render()
        print("rendered", d["records"], "records")
    return 0


if __name__ == "__main__":
    sys.exit(main())
