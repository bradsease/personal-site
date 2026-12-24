# Brad Sease's site

## Edit and publish

Edit the HTML files in `index/public` directly.
Edit `index/public/css/site.css` to change the appearance.
There is no build step, package manager, or JavaScript.

The existing Docker setup serves this folder through Nginx.
The server settings and the other sites have not changed.

For a local preview, serve `index/public` with any static web server.
For example, use Python's built-in HTTP server from that folder.
This preview server does not reproduce Nginx's custom 404 response.

Site files use paths that start with `/`.
Canonical links still identify `https://www.bradsease.com`.
Contact links still open their external services.
No external service is needed to display a page.

## Dark appearance

The home and error pages use a dark charcoal background, light text, and blue links.
This is the default on all screens, regardless of the device's colour preference.
The palette is defined by the custom properties at the start of `@media screen`
in `index/public/css/site.css`. Keyboard focus has a visible blue outline.
Print output keeps the existing light browser styling.
The other two sites are unchanged.

## Files to keep

- `index.html`: The home page.
- `404.html`: The error page. Nginx returns it for an unknown path.
- `sitemap.xml`: Lists only the home page.
- `.well-known/keybase.txt`: The existing verification file. Do not change its text.
- `images/`: The photograph and existing favicon files.
- `fonts/`: Four unmodified font files.
- `licenses/`: Notices for the fonts and the adapted layout.

Hugo is no longer used to edit or publish this site.
The unused Tags and Categories folders, empty feed, and error-page menu have been removed.
Their old URLs return 404.

## Local fonts and licences

The original font files keep the same text and icon appearance.
Do not replace them with system fonts or different icons without a visual check.
The icon fonts need no Font Awesome CSS or JavaScript.

- Lato Bold: Lato v25, Latin, from Google Fonts.
  Source: `https://fonts.gstatic.com/s/lato/v25/S6u9w4BMUTPHh6UVSwiPGQ.woff2`
  Licence: `index/public/licenses/lato.txt`.
- Merriweather Light: Merriweather v33, Latin, from Google Fonts.
  Source: `https://fonts.gstatic.com/s/merriweather/v33/u-4e0qyriQwlOrhSvowK_l5UcA6zuSYEqOzpPe3HOZJ5eX1WtLaQwmYiSeqqJ-k.woff2`
  Licence: `index/public/licenses/merriweather.txt`.
- Solid and brand icons: Font Awesome Free 5.7.2, by Fonticons, Inc.
  Sources: `https://use.fontawesome.com/releases/v5.7.2/webfonts/fa-solid-900.woff2`
  and `https://use.fontawesome.com/releases/v5.7.2/webfonts/fa-brands-400.woff2`.
  Licence: `index/public/licenses/fontawesome.txt`.
- Layout: Adapted from Hugo Coder, copyright 2018 Luiz F. A. de Prá.
  Licence: `index/public/licenses/hugo-coder.txt`.

These files are stored in this repository. They are not downloaded during publication or page loading.
Keep the licence notices when you copy the site.

## Checks

The shared tests in `../tests/test_static_sites.py` use only Python's standard library.
From the repository root, run `python3 -B -m unittest discover -s tests -v`.
The tests are not needed to serve the site.

For visual checks, compare the home and error pages.
Check desktop and phone views, including widths of 768 and 769 pixels.
Check keyboard focus, icon hover colours, and print output.
Confirm that page loading requests only files from the site's own server.

## Existing defects

These defects were not changed as part of the simplification:

- The home page and error page have empty document titles.
