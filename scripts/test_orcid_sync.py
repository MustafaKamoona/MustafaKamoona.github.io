"""Offline unit tests for orcid_sync.py (run: python -m unittest discover -s scripts -v)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import orcid_sync as s  # noqa: E402


def orcid_group(otype, title, dois, year="2026"):
    ids = [{"external-id-type": "doi", "external-id-value": d, "external-id-relationship": "self"} for d in dois]
    return {"external-ids": {"external-id": ids},
            "work-summary": [{"type": otype, "title": {"title": {"value": title}},
                              "publication-date": {"year": {"value": year}},
                              "external-ids": {"external-id": ids}}]}


def crossref(doi, ctype, families=("Kamoona", "Mauricio"), title="A New Paper", year=2027, **kw):
    msg = {"DOI": doi, "type": ctype, "title": [title], "publisher": "IEEE",
           "container-title": ["Some Venue"], "issued": {"date-parts": [[year, 3, 1]]},
           "author": [{"given": "Mustafa A." if f == "Kamoona" else "X", "family": f} for f in families]}
    msg.update(kw)
    return {"message": msg}


class FakeFetch:
    def __init__(self, orcid_groups, crossref_by_doi):
        self.o = {"group": orcid_groups}
        self.c = crossref_by_doi
        self.calls = []

    def __call__(self, url, **_):
        self.calls.append(url)
        if "orcid.org" in url:
            return self.o
        for doi, msg in self.c.items():
            if url.lower().endswith(doi.lower()):
                return msg
        raise ValueError("404 " + url)


DB = {"orcid": "0000-0002-2873-6218", "last_checked": "2026-11-30", "excluded": [{"doi": "10.1/excluded", "reason": "x"}],
      "publications": [{"key": "a", "type": "journal", "year": 2026, "title": "Known", "authors": ["Mustafa A. Kamoona"],
                        "venue": "V", "publisher": "P", "doi": "10.1109/ACCESS.2026.3707637", "oa": "", "links": []}]}


class TestNormalise(unittest.TestCase):
    def test_doi_forms(self):
        for v in ["10.1109/ACCESS.2026.3707637", "https://doi.org/10.1109/access.2026.3707637",
                  "http://dx.doi.org/10.1109/ACCESS.2026.3707637", "doi: 10.1109/ACCESS.2026.3707637 "]:
            self.assertEqual(s.norm_doi(v), "10.1109/access.2026.3707637")

    def test_pages(self):
        self.assertEqual(s._pages("000021-000026"), "21–26")
        self.assertEqual(s._pages("113217"), "113217")

    def test_theme(self):
        self.assertEqual(s.theme_of("Hybrid AC/DC Topologies for the CIGRE"), "acdc")
        self.assertEqual(s.theme_of("Inverter in Islanded Microgrid"), "acdc")
        self.assertEqual(s.theme_of("Fuel Cell Hybrid Electric Vehicle (FCHEV)"), "ev")
        self.assertEqual(s.theme_of("MPPT Strategy for PV Solar Energy Systems"), "pv")
        self.assertEqual(s.theme_of("String Efficiency Insulators"), "other")


class TestClassify(unittest.TestCase):
    def run_compare(self, groups, cr):
        f = FakeFetch(groups, cr)
        works = s.orcid_works("0000-0002-2873-6218", fetch=f)
        return s.compare(DB, works, fetch=f), f

    def test_known_by_normalised_doi_no_crossref_call(self):
        res, f = self.run_compare([orcid_group("journal-article", "Known", ["https://doi.org/10.1109/access.2026.3707637"])], {})
        self.assertEqual(len(res["known"]), 1)
        self.assertFalse(any("crossref" in c for c in f.calls))

    def test_software_and_dataset_ignored(self):
        res, _ = self.run_compare([orcid_group("software", "Code", ["10.5281/zenodo.1"]),
                                   orcid_group("data-set", "Data", ["10.21227/x"])], {})
        self.assertEqual(len(res["ignored"]), 2)
        self.assertEqual(res["accept"] + res["review"], [])

    def test_excluded(self):
        res, _ = self.run_compare([orcid_group("journal-article", "Ex", ["10.1/EXCLUDED"])], {})
        self.assertEqual(len(res["excluded"]), 1)

    def test_accept_journal(self):
        doi = "10.1016/j.test.2027.1"
        res, _ = self.run_compare([orcid_group("journal-article", "New", [doi])],
                                  {doi: crossref(doi, "journal-article", volume="33", **{"article-number": "100"},
                                                 license=[{"URL": "http://creativecommons.org/licenses/by/4.0/"}])})
        self.assertEqual(len(res["accept"]), 1)
        r = res["accept"][0]["detail"]
        self.assertEqual(r["type"], "journal")
        self.assertEqual(r["year"], 2027)
        self.assertIn("vol. 33", r["venue"])
        self.assertIn("art. no. 100", r["venue"])
        self.assertEqual(r["oa"], "Open access · CC BY 4.0")
        self.assertEqual(r["authors"][0], "Mustafa A. Kamoona")

    def test_accept_conference_pages(self):
        doi = "10.1109/conf.2027.5"
        res, _ = self.run_compare([orcid_group("conference-paper", "Conf", [doi])],
                                  {doi: crossref(doi, "proceedings-article", page="000021-000026")})
        self.assertEqual(res["accept"][0]["detail"]["type"], "conference")
        self.assertIn("pp. 21–26", res["accept"][0]["detail"]["venue"])

    def test_type_mismatch_goes_to_review(self):
        doi = "10.1007/978-3-031-1_5"
        res, _ = self.run_compare([orcid_group("journal-article", "Chapter labelled as article", [doi])],
                                  {doi: crossref(doi, "book-chapter")})
        self.assertEqual(res["accept"], [])
        self.assertIn("type mismatch", res["review"][0]["detail"])

    def test_other_author_goes_to_review(self):
        doi = "10.1/other.person"
        res, _ = self.run_compare([orcid_group("journal-article", "Someone else", [doi])],
                                  {doi: crossref(doi, "journal-article", families=("Smith",))})
        self.assertIn("does not include Kamoona", res["review"][0]["detail"])

    def test_no_doi_and_crossref_failure_go_to_review(self):
        res, _ = self.run_compare([orcid_group("journal-article", "No DOI", []),
                                   orcid_group("journal-article", "Missing", ["10.1/missing"])], {})
        self.assertEqual(len(res["review"]), 2)
        self.assertEqual(res["accept"], [])

    def test_preprint_is_not_published(self):
        res, _ = self.run_compare([orcid_group("preprint", "Under review", ["10.48550/arxiv.1"])], {})
        self.assertEqual(res["accept"] + res["review"], [])
        self.assertEqual(len(res["ignored"]), 1)

    def test_duplicate_orcid_groups_accepted_once(self):
        doi = "10.1/dup"
        res, _ = self.run_compare([orcid_group("journal-article", "Dup", [doi]),
                                   orcid_group("journal-article", "Dup (other source)", ["https://doi.org/10.1/DUP"])],
                                  {doi: crossref(doi, "journal-article")})
        self.assertEqual(len(res["accept"]), 1)
        self.assertEqual(len(res["known"]), 1)


class TestRender(unittest.TestCase):
    def test_render_markers_and_counts(self):
        import tempfile
        d = tempfile.mkdtemp()
        with open(os.path.join(d, "publications.html"), "w", encoding="utf-8") as f:
            f.write("a<!-- PUBLIST:START -->old<!-- PUBLIST:END -->b<!-- PUBUPDATED:START -->x<!-- PUBUPDATED:END -->c")
        for n in ("index.html", "cv.html"):
            with open(os.path.join(d, n), "w", encoding="utf-8") as f:
                f.write('<b data-pubcount="journal">9</b><b data-pubcount="conference">9</b>')
        counts = s.render(DB, root=d)
        self.assertEqual(counts, {"journal": 1, "conference": 0, "chapter": 0})
        t = open(os.path.join(d, "publications.html"), encoding="utf-8").read()
        self.assertIn('data-type="journal"', t)
        self.assertIn("30 November 2026", t)
        self.assertNotIn("-->old<", t)
        self.assertNotIn("g-conference", t)  # empty groups are not rendered
        self.assertIn('data-pubcount="journal">1<', open(os.path.join(d, "index.html"), encoding="utf-8").read())


if __name__ == "__main__":
    unittest.main()
