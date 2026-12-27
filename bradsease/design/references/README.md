# Brad Sease · Visual references

These screenshots show the [website specification](../README.md) in practice.
Compare framing, text wrapping and control placement. Background stars on the
profile and in Missions vary on reload.

| View       | Desktop · 1440 × 900                                                          | Phone · 390 × 844                                                       |
| ---------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Profile    | ![Portrait and contact links above the horizon](desktop-profile.webp)         | ![Compact portrait and contacts](phone-profile.webp)                    |
| Gallery    | ![Three full-width rows with descriptions and previews](desktop-gallery.webp) | ![Three rows with wrapped descriptions](phone-gallery.webp)             |
| Control    | ![Spacecraft above a single row of controls](desktop-control.webp)            | ![Spacecraft above two rows of controls](phone-control.webp)            |
| Astrometry | ![Satellite trails and two centered sliders](desktop-astrometry.webp)         | ![Portrait star field with both sliders visible](phone-astrometry.webp) |
| Missions   | ![LEO description beside the globe](desktop-missions.webp)                    | ![LEO description below the globe](phone-missions.webp)                 |
| 404        | ![Page Not Found and link home](desktop-404.webp)                             | ![Link home above the horizon](phone-404.webp)                          |

## Refresh a pair

1. Start the [local preview](../../README.md#local-preview). In Chromium with
   WebGL 2 enabled, use the viewport sizes above in CSS pixels at 2× pixel
   density and 100% zoom. The phone column uses a portrait browser viewport.
2. Enable reduced motion before loading so scenes start paused. Capture the
   profile at the top of `/`, the gallery with **Experience** at the top, or
   the error page at `/404.html`. For scenes, open `/#gnc`, `/#telescope` or
   `/#missions` in a fresh tab. Keep the initial camera, settings and selection.
3. Wait for fonts, previews and textures to load. Move the pointer off controls
   and clear focus highlights. Capture just the viewport and save as lossless
   WebP under the existing names. Check both sizes before replacing the pair.

The gallery and Missions show Earth textures by Solar System Scope under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
See [texture credits](../../index/public/js/scenes/missions/textures/credits.txt)
for sources and rendering changes.
