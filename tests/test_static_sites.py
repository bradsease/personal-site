"""Check all three static sites with Python's standard library."""

from html.parser import HTMLParser
from pathlib import Path
import re
import unittest
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
SITES = {
    "bradsease": "https://www.bradsease.com",
    "bradandcat": "https://www.bradandcat.com",
    "catives": "https://catives.design",
}


def public(site):
    return ROOT / site / "index" / "public"


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__(convert_charrefs=True)
        self.elements = []
        self.feed(path.read_text())

    def handle_starttag(self, tag, attrs):
        self.elements.append((tag, dict(attrs)))


class StaticSiteTests(unittest.TestCase):
    def assert_local_file(self, site, url):
        parsed = urlsplit(url)
        self.assertFalse(parsed.scheme, f"External resource: {url}")
        self.assertFalse(parsed.netloc, f"External resource: {url}")
        self.assertTrue(parsed.path.startswith("/"), f"Use a root path: {url}")
        self.assertTrue((public(site) / parsed.path.lstrip("/")).is_file(), url)

    def test_only_home_and_error_pages_remain(self):
        for site in SITES:
            with self.subTest(site=site):
                pages = sorted(str(p.relative_to(public(site))) for p in public(site).rglob("*.html"))
                self.assertEqual(pages, ["404.html", "index.html"])

    def test_required_public_files_exist(self):
        for site in SITES:
            for name in (
                "index.html",
                "404.html",
                "sitemap.xml",
                "css/site.css",
                "images/profile_pic.png",
                "images/favicon-16x16.png",
                "images/favicon-32x32.png",
            ):
                with self.subTest(site=site, path=name):
                    self.assertTrue((public(site) / name).is_file())

    def test_pages_need_only_local_files_and_no_empty_menu(self):
        for site in SITES:
            for file in public(site).rglob("*.html"):
                with self.subTest(site=site, page=file.name):
                    elements = Page(file).elements
                    self.assertEqual(sum(tag == "main" for tag, _ in elements), 1)
                    for tag, attrs in elements:
                        self.assertNotIn(
                            tag, ("base", "script", "iframe", "object", "embed", "nav", "input")
                        )
                        if "src" in attrs:
                            self.assert_local_file(site, attrs["src"])
                        if tag == "link":
                            rel = attrs.get("rel", "").split()
                            self.assertNotIn("feed", rel)
                            self.assertNotIn("alternate", rel)
                            if "stylesheet" in rel or "icon" in rel:
                                self.assert_local_file(site, attrs["href"])
                        for inline_url in re.findall(r"url\([\"']?([^\"')]+)[\"']?\)", attrs.get("style", "")):
                            self.assert_local_file(site, inline_url)

    def test_styles_need_only_local_fonts(self):
        for site in SITES:
            with self.subTest(site=site):
                css_files = list((public(site) / "css").glob("*.css"))
                self.assertEqual([p.name for p in css_files], ["site.css"])
                css = css_files[0].read_text()
                self.assertNotIn("@import", css)
                urls = re.findall(r"url\([\"']?([^\"')]+)[\"']?\)", css)
                expected = {"/fonts/lato-bold.woff2", "/fonts/merriweather-light.woff2"}
                if site == "bradsease":
                    expected.update({"/fonts/icons-solid.woff2", "/fonts/icons-brands.woff2"})
                self.assertEqual(set(urls), expected)
                self.assertEqual(
                    {p.name for p in (public(site) / "fonts").iterdir()},
                    {Path(url).name for url in expected},
                )
                for url in urls:
                    self.assert_local_file(site, url)
                    self.assertEqual((public(site) / url.lstrip("/")).read_bytes()[:4], b"wOF2")

    def test_home_canonical_and_image(self):
        for site, origin in SITES.items():
            with self.subTest(site=site):
                elements = Page(public(site) / "index.html").elements
                canonical = [
                    attrs["href"]
                    for tag, attrs in elements
                    if tag == "link" and attrs.get("rel") == "canonical"
                ]
                self.assertEqual(canonical, [origin + "/"])
                images = [attrs for tag, attrs in elements if tag == "img"]
                self.assertEqual(len(images), 1)
                self.assertEqual(images[0]["src"], "/images/profile_pic.png")
                self.assertTrue(images[0]["alt"])

    def test_error_links_return_to_same_site(self):
        for site in SITES:
            with self.subTest(site=site):
                links = [
                    attrs["href"]
                    for tag, attrs in Page(public(site) / "404.html").elements
                    if tag == "a"
                ]
                self.assertEqual(links, ["/"])

    def test_unused_sections_and_feeds_are_removed(self):
        for site, origin in SITES.items():
            with self.subTest(site=site):
                for section in ("tags", "categories"):
                    self.assertFalse((public(site) / section).exists())
                self.assertFalse((public(site) / "index.xml").exists())
                for file in public(site).rglob("*.html"):
                    for _, attrs in Page(file).elements:
                        path = urlsplit(attrs.get("href", "")).path
                        self.assertFalse(path.startswith(("/tags/", "/categories/")), file)
                        self.assertNotEqual(path, "/index.xml")
                sitemap = ET.parse(public(site) / "sitemap.xml")
                locations = [
                    node.text
                    for node in sitemap.findall(".//{http://www.sitemaps.org/schemas/sitemap/0.9}loc")
                ]
                self.assertEqual(locations, [origin + "/"])

    def test_licences_are_present(self):
        for site in SITES:
            names = ["lato", "merriweather", "hugo-coder"]
            if site == "bradsease":
                names.append("fontawesome")
            for name in names:
                with self.subTest(site=site, licence=name):
                    self.assertGreater(
                        (public(site) / "licenses" / f"{name}.txt").stat().st_size, 1000
                    )

    def test_brad_contact_links_and_verification_are_kept(self):
        elements = Page(public("bradsease") / "index.html").elements
        links = [attrs for tag, attrs in elements if tag == "a"]
        self.assertEqual(
            [(a["aria-label"], a["href"]) for a in links],
            [
                ("Email", "mailto:contact@bradsease.com"),
                ("Research Gate", "https://researchgate.net/profile/Brad_Sease"),
                ("Github", "https://github.com/bradsease"),
                ("LinkedIn", "https://linkedin.com/in/bradsease/"),
                ("Keybase", "https://keybase.io/bradsease"),
            ],
        )
        icons = [attrs for tag, attrs in elements if tag == "i"]
        self.assertEqual(len(icons), 5)
        self.assertTrue(all(i.get("aria-hidden") == "true" for i in icons))
        self.assertTrue((public("bradsease") / ".well-known" / "keybase.txt").is_file())

    def test_no_generator_or_package_install_is_needed(self):
        for site in SITES:
            with self.subTest(site=site):
                self.assertFalse((public(site).parent / "dev").exists())
                self.assertEqual(list(public(site).rglob("*.js")), [])
                self.assertEqual(list(public(site).rglob("package*.json")), [])


if __name__ == "__main__":
    unittest.main()
