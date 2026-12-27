# Brad Sease's site

## Edit and publish

Edit the HTML files in `index/public` directly.
Edit `index/public/css/site.css` to change the appearance.
There is no build step or package manager. The homepage progressively enhances with
local native JavaScript modules; the profile and all contacts work without JavaScript.
Interactive changes live in `index/public/index.html`, `css/site.css`, and `js/`
under that same public directory. Regression tests live in repository-level
`tests/`, not in the deployed tree.

The web server serves this folder. Server and deployment settings are maintained separately.

For a local preview, serve `index/public` with any static web server.
For example, use Python's built-in HTTP server from that folder.
This preview server may not reproduce the production custom 404 response.

HTML asset paths start with `/`; JavaScript modules use relative local imports.
Canonical links still identify `https://www.bradsease.com`.
Contact links still open their external services.
No external service is needed to display a page.

## Dark appearance

The homepage uses Twilight violet navy, pale text, and periwinkle highlights.
The error page retains its dark charcoal background and blue links.
This is the default on all screens, regardless of the device's colour preference.
The palettes are custom properties in `index/public/css/site.css`: the screen
`:root` retains the error-page palette, and `body.portfolio-page` overrides it
for the homepage. Focus outlines are periwinkle on home and blue on the error page.
Print output keeps the existing light browser styling.
The other two sites are unchanged.

## Files to keep

- `index.html`: The home page, titled “Brad Sease, PhD · Aerospace Engineer”.
- `404.html`: The unchanged error page used for an unknown path.
  Its pre-existing empty document title remains an outstanding issue.
- `sitemap.xml`: Lists only the home page.
- `.well-known/keybase.txt`: The existing verification file. Do not change its text.
- `images/`: The photograph and existing favicon files.
- `fonts/`: Four unmodified font files.
- `licenses/`: Notices for the fonts and the adapted layout.
- `js/`: The interactive shell, independent scene modules, and pinned local Three.js.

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

From the repository root, deterministic scene-model, controls, clock and lifecycle
tests use Node's built-in test runner, with no installed dependencies:

```sh
node --test tests/bradsease/*.mjs
```

On older Node releases that do not detect native `.js` ES modules automatically,
use this flag (supported by Node 18.20+ and 20.10+):

```sh
node --experimental-default-type=module --test tests/bradsease/*.mjs
```

Run just the actual-clock regression suite with
`node --test tests/bradsease/shell-clock.mjs`. It supplies fake document visibility
and RAF scheduling; it does not copy the clock implementation or need a browser.

For visual checks, compare the home and error pages.
Check desktop and phone views, including widths of 768 and 769 pixels.
Check keyboard focus, icon hover colours, and print output.
Confirm that page loading requests only files from the site's own server.

## Interactive portfolio

Scroll or use the arrow at the horizon to reach the **Experience** gallery.
The same three icons move into the scene switcher. The profile and contacts
remain usable without JavaScript.

- **Control** (`#gnc`) uses Three.js for spacecraft pointing.
- **Astrometry** (`#telescope`) uses Canvas 2D for exposures and detector noise.
- **Missions** (`#missions`) opens the Three.js [Orbital Atlas](design/missions/README.md).
  The previous station-access simulation is no longer registered.

Astrometry (`#telescope`) pans with a mouse or one-finger drag, or arrow keys while
the canvas is focused (Shift + arrows move farther). Its centered toolbar contains
only exposure and detector-noise sliders. It does not use phone-motion aiming or
request motion-sensor permissions.

`index/public/js/registry.js` defines the order, names, icons, renderers and lazy
imports. Each gallery preview uses `images/<id>.jpg`. The atlas keeps its CSS,
local textures, credits and orbit data in `js/scenes/missions/`. No runtime
requests to external data providers are required.

The shell owns history, focus, reduced motion, one animation clock, sizing, canvases
and renderer lifecycle. Launch pushes one history entry, and switching scenes
replaces it. Back or Escape returns to the original gallery row. Escape first
closes a selected mission. Home takes you straight to the profile, as does
exiting a direct fragment link. A failed launch restores the originating row
or profile and announces the failure. Scene snapshots survive until reload.

### Scene contract

Each scene exports named `mount({ canvas, renderer, controls, signal, state,
invalidate, announce, paused })`. `controls` is a DOM flex row; append native
buttons, icon labels and real range inputs. Buttons need accessible names and
pressed states. `canvas` is focusable. `renderer` is a `WebGLRenderer` or a 2D
context, not a factory or wrapper.

Return `resize(width, height, pixelRatio)`, `update(dt)`, `draw()`, `snapshot()`,
and `dispose()`. Elapsed `dt` is seconds, excludes paused/hidden time and is capped
at 100 ms after a slow frame. Return a dirty boolean from `update`. Call
`invalidate()` for input even when paused; the shell schedules a single still
frame. Optional `setPaused(boolean)` receives playback changes, and optional
`escape()` returns `true` when a local cancel consumed Escape. The initial pause
state is passed at mount; reduced motion starts paused. Do not create another
animation loop. Register event listeners with the supplied AbortSignal; release
pointer capture and dispose scene-owned GPU resources in `dispose()`.
Snapshots should contain plain scenario values, never DOM/GPU objects.

Three.js **0.169.0 (r169)** is pinned in `js/vendor/three/three.module.js`, fetched
from the published `three@0.169.0` package. Its unmodified MIT license is alongside
it in `js/vendor/three/LICENSE`. `js/shared/three.js` exports the `THREE` namespace
and renderer/resource helpers. The library is loaded only on first entry to a 3D
experience. Direct 3D switches reuse one renderer/canvas; returning home or opening
telescope disposes it and releases the WebGL context. Pixel ratio is capped at 2.

### Reproducible integration checks

From the repository root:

```sh
python3 -m http.server 8080 --directory bradsease/index/public
```

Open `http://localhost:8080/` and use this browser regression sequence:

Check the gallery with both the arrow and manual scrolling. With motion enabled,
increase the viewport height during the arrow animation (for example, from
670 to 780 px on a phone or 800 to 900 px on desktop). After scrolling stops,
the Experience header should be flush with the top and the entire Missions row
visible. Also check 667 × 310 in landscape and the return from a scene with Escape.

1. In a fresh session with Network recording, open home, then telescope. Neither
   may request `shared/three.js` or `vendor/three/three.module.js`. Repeat with
   WebGL 2 disabled: home, contacts and telescope still work; either 3D entry
   returns safely to the profile. Re-enable WebGL 2 for the remaining checks.
2. Change GNC gain/damping and telescope exposure/noise; select TDRS-13 in Missions
   and rotate its view. Switch between all three, pause each, and verify its
   settings/scenario/view return rather than resetting. Reload resets these
   in-memory snapshots, but one Back still exits after a scene reload.
3. In GNC, save `window.saved3D = document.querySelector('#viewport canvas:not([hidden])')`
   in DevTools. Switch Control ↔ Missions ten times. The visible canvas must remain
   `saved3D`, only the current controls remain, and no extra canvases accumulate.
   Return home: `saved3D.isConnected` must be false. Re-enter 3D: its canvas must
   be new. Repeat this cycle and check for stable renderer resource use.
4. With Network throttled, rapidly choose Control → Missions → Astrometry, then Home
   or Escape while loading. Only the final choice may mount; no stale controls,
   canvases or focus changes may appear later. Back exits after direct switches.
5. Pause, resize and adjust controls: input redraws without resuming animation.
   Hide the tab for several seconds; returning must not advance by hidden time.
   Block one scene module in Network and repeat its launch: profile and other
   scenes remain usable, and failure leaves no duplicate home entry for Back.

Also test Tab/Enter/Escape, reduced motion, 768/769 px, phone landscape and portrait,
and print while a scene is open (only the profile prints). Verify telescope
one-finger dragging and focused keyboard panning on real devices.
See `design/README.md` for the original design studies (their phone-motion controls
are not part of the current Astrometry experience) and `design/missions/README.md` for atlas checks.
