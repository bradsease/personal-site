# Brad and Cat's site

Edit `index/public/index.html` and `index/public/404.html` directly.
Edit `index/public/css/site.css` to change the appearance.
There is no build step, package manager, or JavaScript.

The home photograph keeps its original size, shape, and position.
The image file has not changed.
The home page and error page use local paths for all required files.
The error page has no empty menu.
Unknown URLs, including the old Tags, Categories, and feed URLs, return 404.
The sitemap lists only `https://www.bradandcat.com/`.

## Fonts and licences

`fonts/` contains the original Lato Bold and Merriweather Light font files.
`licenses/` contains their notices and the Hugo Coder layout licence.
Keep these notices when you copy the site.
The source URLs are recorded in [Brad's font notes](../bradsease/README.md#local-fonts-and-licences).
This is a documentation link, not a file dependency.
This site does not load fonts, styles, or images from another site.

## Publish and check

The web server serves `index/public`. Server and deployment settings are maintained separately.
Serve that folder with a static web server for a local preview.
A simple preview server might not reproduce the production custom 404 response.
See the [shared tests](../README.md#tests).

The empty document titles remain unchanged.
