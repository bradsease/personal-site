"""Check all three static sites with Python's standard library."""

from html.parser import HTMLParser
from pathlib import Path
import re
import struct
import unittest
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
BRAD_DESIGN = ROOT / "bradsease" / "design"
SITES = {
    "bradsease": "https://www.bradsease.com",
    "bradandcat": "https://www.bradandcat.com",
    "catives": "https://catives.design",
}


def public(site):
    return ROOT / site / "index" / "public"


def brad_experiences():
    spec = (BRAD_DESIGN / "README.md").read_text()
    # The experience headings give the public names and URL fragments in gallery order.
    headings = re.findall(r"^### (.+?) \(`#([\w-]+)`\)\s*$", spec, re.MULTILINE)
    return [(fragment, name) for name, fragment in headings]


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
                pages = sorted(
                    str(p.relative_to(public(site)))
                    for p in public(site).rglob("*.html")
                )
                self.assertEqual(pages, ["404.html", "index.html"])

    def test_required_public_files_exist(self):
        for site in SITES:
            required = [
                "index.html",
                "404.html",
                "sitemap.xml",
                "css/site.css",
                "images/favicon-16x16.png",
                "images/favicon-32x32.png",
            ]
            if site == "bradsease":
                required.extend(
                    ["favicon.ico", "images/profile_pic.avif", "images/profile_pic.jpg"]
                )
            else:
                required.append("images/profile_pic.png")
            for name in required:
                with self.subTest(site=site, path=name):
                    self.assertTrue((public(site) / name).is_file())

    def test_pages_need_only_local_files_and_no_empty_menu(self):
        for site in SITES:
            for file in public(site).rglob("*.html"):
                with self.subTest(site=site, page=file.name):
                    elements = Page(file).elements
                    self.assertEqual(sum(tag == "main" for tag, _ in elements), 1)
                    for tag, attrs in elements:
                        interactive_home = (
                            site == "bradsease" and file.name == "index.html"
                        )
                        forbidden = ("base", "iframe", "object", "embed")
                        if not interactive_home:
                            forbidden += ("script", "nav", "input")
                        self.assertNotIn(tag, forbidden)
                        if tag == "script":
                            self.assertEqual(
                                attrs, {"type": "module", "src": "/js/main.js"}
                            )
                        if "src" in attrs:
                            self.assert_local_file(site, attrs["src"])
                        if "srcset" in attrs:
                            for candidate in attrs["srcset"].split(","):
                                url = candidate.strip().split()[0]
                                self.assert_local_file(site, url)
                        if tag == "link":
                            rel = attrs.get("rel", "").split()
                            self.assertNotIn("feed", rel)
                            self.assertNotIn("alternate", rel)
                            if "stylesheet" in rel or "icon" in rel:
                                self.assert_local_file(site, attrs["href"])
                        for inline_url in re.findall(
                            r"url\([\"']?([^\"')]+)[\"']?\)", attrs.get("style", "")
                        ):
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
                self.assertEqual(set(urls), expected)
                self.assertEqual(
                    {p.name for p in (public(site) / "fonts").iterdir()},
                    {Path(url).name for url in expected},
                )
                for url in urls:
                    self.assert_local_file(site, url)
                    self.assertEqual(
                        (public(site) / url.lstrip("/")).read_bytes()[:4], b"wOF2"
                    )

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
                self.assertTrue(images[0]["alt"])
                if site == "bradsease":
                    sources = [attrs for tag, attrs in elements if tag == "source"]
                    self.assertEqual(
                        sources,
                        [
                            {
                                "srcset": "/images/profile_pic.avif",
                                "type": "image/avif",
                            }
                        ],
                    )
                    self.assertEqual(images[0]["src"], "/images/profile_pic.jpg")
                    self.assertEqual(images[0]["width"], "400")
                    self.assertEqual(images[0]["height"], "400")
                    self.assertEqual(images[0]["fetchpriority"], "high")
                    avif = (public(site) / "images" / "profile_pic.avif").read_bytes()
                    self.assertEqual(avif[4:12], b"ftypavif")
                    jpg = (public(site) / "images" / "profile_pic.jpg").read_bytes()
                    self.assertEqual(jpg[:3], b"\xff\xd8\xff")
                else:
                    self.assertEqual(images[0]["src"], "/images/profile_pic.png")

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
                        self.assertFalse(
                            path.startswith(("/tags/", "/categories/")), file
                        )
                        self.assertNotEqual(path, "/index.xml")
                sitemap = ET.parse(public(site) / "sitemap.xml")
                locations = [
                    node.text
                    for node in sitemap.findall(
                        ".//{http://www.sitemaps.org/schemas/sitemap/0.9}loc"
                    )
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
        self.assertEqual([attrs for tag, attrs in elements if tag == "i"], [])
        icons = [
            attrs
            for tag, attrs in elements
            if tag == "svg" and "icon" in attrs.get("class", "").split()
        ]
        self.assertEqual(len(icons), 5)
        self.assertTrue(all(i.get("aria-hidden") == "true" for i in icons))
        self.assertTrue(all(i.get("fill") == "currentColor" for i in icons))
        self.assertTrue(all("viewbox" in i for i in icons))
        html = (public("bradsease") / "index.html").read_text()
        self.assertIn("Font Awesome Free 5.7.2", html)
        self.assertIn("https://fontawesome.com/license/free", html)
        self.assertIn("CC BY 4.0", html)
        self.assertTrue((public("bradsease") / ".well-known" / "keybase.txt").is_file())

    def test_brad_root_favicon_ico(self):
        site = public("bradsease")
        data = (site / "favicon.ico").read_bytes()
        reserved, image_type, count = struct.unpack_from("<HHH", data, 0)
        self.assertEqual((reserved, image_type, count), (0, 1, 2))
        frames = {}
        for index in range(count):
            width, height, _, _, planes, bpp, size, offset = struct.unpack_from(
                "<BBBBHHII", data, 6 + index * 16
            )
            self.assertEqual((planes, bpp), (1, 32))
            payload = data[offset : offset + size]
            self.assertEqual(len(payload), size)
            self.assertEqual(payload[:8], b"\x89PNG\r\n\x1a\n")
            png_width, png_height = struct.unpack_from(">II", payload, 16)
            self.assertEqual((width or 256, height or 256), (png_width, png_height))
            frames[(png_width, png_height)] = payload
        self.assertEqual(set(frames), {(16, 16), (32, 32)})
        self.assertEqual(
            frames[(16, 16)], (site / "images" / "favicon-16x16.png").read_bytes()
        )
        self.assertEqual(
            frames[(32, 32)], (site / "images" / "favicon-32x32.png").read_bytes()
        )

    def test_brad_pages_share_twilight_with_accessible_contrast(self):
        site = public("bradsease")
        for page in ("index.html", "404.html"):
            styles = [
                attrs["href"]
                for tag, attrs in Page(site / page).elements
                if tag == "link" and attrs.get("rel") == "stylesheet"
            ]
            self.assertIn("/css/site.css", styles, page)
        css = (site / "css" / "site.css").read_text()
        palette = re.search(r"@media screen\s*\{\s*:root\s*\{([^}]+)\}", css)
        self.assertIsNotNone(palette, "Keep dark colours scoped to screens, not print")
        self.assertIn("color-scheme: dark;", palette[1])
        colours = dict(re.findall(r"--([\w-]+):\s*(#[0-9a-f]{6});", palette[1]))
        spec = (BRAD_DESIGN / "README.md").read_text()
        roles = re.findall(
            r"^\|\s*([\w-]+)\s*\|\s*`(#[\da-fA-F]{6})`\s*\|", spec, re.MULTILINE
        )
        self.assertEqual(
            colours,
            {role.lower(): value.lower() for role, value in roles},
            "Keep the Twilight table and shared screen palette in sync",
        )

        def luminance(hex_colour):
            channels = [int(hex_colour[i : i + 2], 16) / 255 for i in (1, 3, 5)]
            linear = [
                c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
                for c in channels
            ]
            return sum(
                c * weight for c, weight in zip(linear, (0.2126, 0.7152, 0.0722))
            )

        for surface in ("background", "artwork"):
            background = luminance(colours[surface])
            self.assertLess(background, 0.05)
            self.assertIn(f"var(--{surface})", css)
            for name in ("text", "heading", "muted", "accent"):
                with self.subTest(surface=surface, colour=name):
                    contrast = (luminance(colours[name]) + 0.05) / (background + 0.05)
                    self.assertGreaterEqual(contrast, 4.5)
                    self.assertIn(f"var(--{name})", css)
        self.assertIn("background-color: var(--background);", css)
        self.assertRegex(
            css, r"a:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent\)"
        )

    def test_public_directories_are_self_contained(self):
        for site in SITES:
            with self.subTest(site=site):
                self.assertFalse((public(site).parent / "dev").exists())
                if site != "bradsease":
                    self.assertEqual(list(public(site).rglob("*.js")), [])
                else:
                    scripts = list(public(site).rglob("*.js"))
                    self.assertTrue(scripts)
                    self.assertTrue(
                        all(p.is_relative_to(public(site) / "js") for p in scripts)
                    )
                self.assertEqual(list(public(site).rglob("package*.json")), [])
                self.assertEqual(list(public(site).rglob("*.ts")), [])
                self.assertEqual(list(public(site).rglob("*.map")), [])

    def test_brad_build_preserves_native_module_paths(self):
        source = public("bradsease").parent / "src"
        output = public("bradsease") / "js"
        expected = {
            path.relative_to(source).with_suffix(".js")
            for path in source.rglob("*.ts")
            if not path.name.endswith(".d.ts")
        }
        published = {
            path.relative_to(output)
            for path in output.rglob("*.js")
            if not path.is_relative_to(output / "vendor")
        }
        self.assertIn(Path("main.js"), expected)
        self.assertEqual(published, expected)

    def test_brad_module_boundary_and_local_library(self):
        base = public("bradsease") / "js"
        registry = (base / "registry.js").read_text()
        scenes = brad_experiences()
        self.assertTrue(
            scenes, "Missing experience headings in the website specification"
        )
        self.assertEqual(
            len(scenes), len({scene for scene, _ in scenes}), "Duplicate scene fragment"
        )
        self.assertEqual(
            re.findall(r"id:\s*'([^']+)',\s*accessibleName:\s*'([^']+)'", registry),
            scenes,
            "Registry names, fragments and order must match the specification",
        )
        published = {path.parent.name for path in (base / "scenes").glob("*/index.js")}
        self.assertEqual(published, {scene for scene, _ in scenes})
        for scene, _ in scenes:
            self.assertTrue((base.parent / "images" / f"{scene}.jpg").is_file())
            self.assertIn(f"import('./scenes/{scene}/index.js')", registry)
        self.assertNotIn("three", (base / "shared" / "controls.js").read_text().lower())
        main = (base / "main.js").read_text()
        self.assertIn("import('./shared/three.js')", main)
        self.assertNotRegex(main, r"import\s+.*from\s+['\"][^'\"]*three")
        vendor = base / "vendor" / "three"
        self.assertIn("169", (vendor / "three.module.js").read_text()[:10000])
        self.assertIn("MIT License", (vendor / "LICENSE").read_text())
        for path in base.rglob("*.js"):
            source = path.read_text()
            # Only import specifiers are checked, not attribution URLs in source comments.
            specifiers = re.findall(
                r"(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)(['\"])([^'\"]+)\1", source
            )
            for _, specifier in specifiers:
                with self.subTest(module=path, import_path=specifier):
                    self.assertTrue(specifier.startswith("."), specifier)
                    target = (path.parent / specifier).resolve()
                    self.assertTrue(target.is_relative_to(base.resolve()))
                    self.assertTrue(target.is_file(), str(target))
                    # Only the registry can load a different experience.
                    if (
                        target.is_relative_to(base / "scenes")
                        and path != base / "registry.js"
                    ):
                        scene = target.relative_to(base / "scenes").parts[0]
                        self.assertTrue(path.is_relative_to(base / "scenes" / scene))
                    if path.is_relative_to(base / "scenes"):
                        self.assertNotIn(
                            target, (base / "main.js", base / "registry.js")
                        )

    def test_brad_visual_references_cover_the_spec(self):
        folder = BRAD_DESIGN / "references"
        index = (folder / "README.md").read_text()
        self.assertIn(
            "](references/README.md)", (BRAD_DESIGN / "README.md").read_text()
        )
        expected = [
            "Profile",
            "Gallery",
            *(name for _, name in brad_experiences()),
            "404",
        ]
        rows = [
            line for line in index.splitlines() if line.startswith("|") and "![" in line
        ]
        self.assertEqual([row.split("|")[1].strip() for row in rows], expected)
        for view, row in zip(expected, rows):
            with self.subTest(view=view):
                slug = view.lower().replace(" ", "-")
                images = re.findall(r"!\[[^\]]+\]\(([^)]+)\)", row)
                self.assertEqual(images, [f"desktop-{slug}.webp", f"phone-{slug}.webp"])
                for image in images:
                    with (folder / image).open("rb") as file:
                        self.assertEqual(file.read(12)[8:], b"WEBP", image)

    def test_brad_shell_accessibility_and_print(self):
        elements = Page(public("bradsease") / "index.html").elements
        by_id = {attrs["id"]: (tag, attrs) for tag, attrs in elements if "id" in attrs}
        self.assertEqual(by_id["experiences"][0], "nav")
        self.assertEqual(by_id["explore"][1]["aria-controls"], "launch")
        self.assertEqual(by_id["launch"][1]["aria-labelledby"], "gallery-title")
        for name in ("explore", "up"):
            self.assertEqual(by_id[name][0], "button")
            self.assertTrue(by_id[name][1]["aria-label"])
        for name in ("explore", "launch", "experiences"):
            self.assertIn("hidden", by_id[name][1])
        self.assertEqual(by_id["scene-status"][1]["aria-live"], "polite")
        self.assertEqual(by_id["scene-controls"][1]["role"], "group")
        css = (public("bradsease") / "css" / "site.css").read_text()
        self.assertIn("@media print", css)
        self.assertIn("#profile[hidden]", css)
        self.assertIn("prefers-reduced-motion", css)
        self.assertIn("touch-action: none", css)


if __name__ == "__main__":
    unittest.main()
