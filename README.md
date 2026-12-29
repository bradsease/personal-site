# Personal Sites

Each site has only a home page and a 404 page.
Edit HTML and CSS directly. Brad Sease's interactive portfolio also has a
TypeScript build. The other two sites need no build step.

- [Brad Sease](bradsease/README.md)
- [Brad and Cat](bradandcat/README.md)
- [Cat Ives](catives/README.md)

The [deployment workflow](.github/workflows/deploy.yml) builds and tests the
sites before syncing their public directories. Web-server configuration lives
outside this repository.
Each `index/public` folder is independent. No site loads files from another site.
The Tags and Categories pages, feeds, and empty error-page menus have been removed.
Each sitemap lists only its own home page.

## Build and test

From the repository root with Node.js 24 and Python 3, run

```bash
npm ci
npm run build
python3 -B -m unittest discover -s tests -v
node --test tests/bradsease/*.mjs
```

See the [site guide](bradsease/README.md#checks) for browser checks.

For visual checks, compare desktop and phone views.
Include widths of 768 and 769 pixels, and check print output.
Unknown URLs must return HTTP 404 with the site's error page.
The error page's home link must return to the same site.
