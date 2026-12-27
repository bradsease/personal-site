# Personal Sites

Each site has only a home page and a 404 page.
Edit the HTML and CSS directly. No build step or package install is needed.
All files needed to display the pages are stored with each site.

- [Brad Sease](bradsease/README.md)
- [Brad and Cat](bradandcat/README.md)
- [Cat Ives](catives/README.md)

Web-server and deployment configuration is maintained separately from this repository.
Each `index/public` folder is independent. No site loads files from another site.
The Tags and Categories pages, feeds, and empty error-page menus have been removed.
Each sitemap lists only its own home page.

## Tests

The shared tests use only Python's standard library.
From the repository root, run:

```bash
python3 -B -m unittest discover -s tests -v
```

For Brad Sease's interactive portfolio, also run `node --test tests/bradsease/*.mjs`.
See the [site guide](bradsease/README.md#checks) for browser checks and older Node versions.

For visual checks, compare desktop and phone views.
Include widths of 768 and 769 pixels, and check print output.
Unknown URLs must return HTTP 404 with the site's error page.
The error page's home link must return to the same site.
