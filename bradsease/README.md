# Brad Sease's site

When changing what visitors see or how the site behaves, update the
[website specification](design/README.md) and the relevant regression tests
in the same change. For visual changes, compare both layouts against the
[reference screenshots](design/references/README.md) and refresh the affected
pairs after reviewing the differences.

## Edit and publish

Edit the portfolio TypeScript in `index/src` and static assets in `index/public`.
From the repository root with Node.js 24, run

```sh
npm ci
npm run build
```

Rebuild after editing TypeScript. The build runs strict type checking, then
strips types and formats each module into `index/public/js`. The emitted files
are ignored by Git. Keep the `.js` extensions on relative imports so the browser
loads the same native modules and lazy imports. The vendored library stays in
place. Its type declarations come from the matching version of `@types/three`.

The [deployment workflow](../.github/workflows/deploy.yml) builds and tests
before syncing `index/public` on beta and main. The server only serves static
files. Server configuration lives outside this repository.
Use root-relative HTML asset paths, relative native ES module imports and local
assets. Keep canonical links on `https://www.bradsease.com`.

### Local preview

After building, run this command from the repository root.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory bradsease/index/public
```

Open [the homepage](http://127.0.0.1:8080/). Preview [the error page](http://127.0.0.1:8080/404.html)
directly because this server uses its own response for unknown paths.

## Published files

- `index.html` is the homepage, titled “Brad Sease, PhD · Aerospace Engineer”.
- `404.html` handles unknown paths and links back to the homepage.
- `sitemap.xml` lists only the homepage.
- `favicon.ico` bundles the 16 and 32 px favicons for root requests.
- `.well-known/keybase.txt` contains verification text. Keep it unchanged.
- `images/` holds the portrait, gallery previews and favicons.
- `fonts/` holds the two local text font files.
- `licenses/` contains notices for the fonts, icons and adapted layout.
- `css/site.css` defines the site layout, screen colors, shared controls and print rules.
- `js/` contains the interactive shell, scene modules and pinned local Three.js.

The gallery image `images/missions.jpg` is an atlas render.
See the [Solar System Scope texture credits](index/public/js/scenes/missions/textures/credits.txt)
for attribution, rendering changes and the CC BY 4.0 licence.

## Local fonts, icons and licences

The original text font files and inline SVG icons keep the same appearance.
Do not replace them with system fonts or different icons without a visual check.
The contact icons are inlined directly in `index.html` and need no icon font,
Font Awesome CSS or JavaScript.

- Lato Bold: Lato v25, Latin, from Google Fonts.
  Source: `https://fonts.gstatic.com/s/lato/v25/S6u9w4BMUTPHh6UVSwiPGQ.woff2`
  Licence: `index/public/licenses/lato.txt`.
- Merriweather Light: Merriweather v33, Latin, from Google Fonts.
  Source: `https://fonts.gstatic.com/s/merriweather/v33/u-4e0qyriQwlOrhSvowK_l5UcA6zuSYEqOzpPe3HOZJ5eX1WtLaQwmYiSeqqJ-k.woff2`
  Licence: `index/public/licenses/merriweather.txt`.
- Contact icons: Font Awesome Free 5.7.2, by Fonticons, Inc., under CC BY 4.0
  (`https://creativecommons.org/licenses/by/4.0/`).
  Sources: `solid/envelope.svg`, `solid/graduation-cap.svg`, `solid/key.svg`,
  `brands/github.svg` and `brands/linkedin.svg` from
  `https://github.com/FortAwesome/Font-Awesome/tree/5.7.2/svgs/`.
  Changes: inlined in `index.html` with `class="icon"`, `aria-hidden="true"`,
  `fill="currentColor"` and CSS sizing; `viewBox` and `<path>` geometry are
  unchanged. Brand icons (`github`, `linkedin`) are used only to link to Brad's
  profiles on those services.
  Licence: `index/public/licenses/fontawesome.txt`.
- Favicon: Lucide's orbit icon, by Lucide Icons and Contributors, under the ISC
  licence. Source: https://github.com/lucide-icons/lucide/blob/main/icons/orbit.svg.
  Changes: colored periwinkle and rendered as transparent 16 and 32 px PNGs and
  a root `favicon.ico`.
  Licence: `index/public/licenses/lucide.txt`.
- Layout: Adapted from Hugo Coder, copyright 2018 Luiz F. A. de Prá.
  Licence: `index/public/licenses/hugo-coder.txt`.

These assets are stored in this repository. They are not downloaded during publication or page loading.
Keep the licence notices and attribution comments when you copy the site.

## Checks

`npm run lint` rejects TypeScript casts (including `as const` and angle-bracket
syntax), postfix non-null assertions and definite assignment assertions in
`index/src`. Use inference, type annotations or `satisfies` for known values.
Validate uncertain values at runtime and let TypeScript narrow their types.

Run both suites from the repository root after building. They exercise the files served to visitors.

```sh
python3 -B -m unittest discover -s tests -v
node --test tests/bradsease/*.mjs
```

The Python tests compare the spec's Twilight table with the shared CSS palette
and its experience headings with the registry. They check that the reference
index includes both images for each view. Review the images manually for visual
changes.

The Node tests cover scenes, controls, timing and navigation. To run just the
gallery and navigation checks, use `node --test tests/bradsease/shell-navigation.mjs`.
They run the site's navigation code with simulated browser events and scenes.
Use the [browser checks](#reproducible-integration-checks) for layout and rendering.

## Interactive portfolio

[registry.ts](index/src/registry.ts) defines the gallery and switcher order,
names, descriptions, icons, renderers and lazy imports. Each preview uses
`images/<id>.jpg`. [main.ts](index/src/main.ts) manages history, focus,
playback, sizing, snapshots and renderer lifetime.

- [Control](index/public/js/scenes/gnc/README.md) uses Three.js for spacecraft pointing.
- [Astrometry](index/public/js/scenes/telescope/README.md) uses Canvas 2D for exposures.
- [Missions](design/missions/README.md) uses Three.js for the orbital atlas.
  Its TypeScript data lives in `index/src/scenes/missions/`. Styles, textures
  and credits live in `index/public/js/scenes/missions/`.

### Scene contract

The [shared types](index/src/shared/scene.d.ts) describe the scene lifecycle.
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
it in `js/vendor/three/LICENSE`. [shared/three.ts](index/src/shared/three.ts) exports the `THREE` namespace
and renderer/resource helpers. The library is loaded only on first entry to a 3D
experience. Direct 3D switches reuse one renderer/canvas; returning home or opening
Astrometry disposes it and releases the WebGL context. Pixel ratio is capped at 2.

### Rendering performance

Control and Missions keep the canvas hit area and camera projection at viewport
size. They use CSS padding to exclude empty margins from the WebGL drawing
buffer at the existing pixel ratio. Missions bounds all trajectories, including
the moving Earth in the L2 view. Control bounds the beam and spacecraft after
caching its distant scenery. Check that dragging in the margins works and the
focus outline still surrounds the viewport.

For before-and-after measurements, use the same browser, GPU, display refresh
rate, CSS dimensions and pixel ratio. Let the scene and textures load, then
record the browser's frame timeline for at least five seconds during playback.
Measure Control with a stationary camera and again while orbiting. Measure LEO,
GEO, Moon and L2 separately. Repeat on a high-density phone layout. Record
frame intervals as well as FPS, since the display can cap the frame rate.

### Reproducible integration checks

Use the [local preview](#local-preview) for these browser checks. Compare the
profile, gallery, scenes and error page at desktop and phone sizes, including
768 and 769 px widths. Check focus, hover and print styles. Confirm that page
loads request only local assets.

Check the gallery with both the arrow and manual scrolling. With motion enabled,
increase the viewport height during the arrow animation (for example, from
670 to 780 px on a phone or 800 to 900 px on desktop). After scrolling stops,
the Experience header should be flush with the top and the entire Missions row
visible. Also check 667 × 310 in landscape and the return from a scene with Escape.

1. In a fresh session with Network recording, open home, then Astrometry. Neither
   may request `shared/three.js` or `vendor/three/three.module.js`. Repeat with
   WebGL 2 disabled and verify the profile, contacts and Astrometry still work.
   Failed 3D launches restore the original gallery row or the profile for a
   direct link. Re-enable WebGL 2 for the remaining checks.
2. Adjust gain and damping in Control and exposure and noise in Astrometry.
   Select TDRS-13 in Missions and rotate the view. Switch among all three
   and verify that settings, views and mission selection survive each switch.
   Reload clears the snapshots. One Back should still exit the scene.
3. In Control, save `window.saved3D = document.querySelector('#viewport canvas:not([hidden])')`
   in DevTools. Switch Control ↔ Missions ten times. The visible canvas must remain
   `saved3D`. Control may also have one noninteractive, aria-hidden background
   canvas. It must disappear on exit. Only the current controls should remain.
   Return home: `saved3D.isConnected` must be false. Re-enter 3D: its canvas must
   be new. Repeat this cycle and check for stable renderer resource use.
4. With Network throttled, rapidly choose Control → Missions → Astrometry, then Home
   or Escape while loading. Only the final choice may mount. Watch for stale
   controls, canvases or focus changes. Back exits after direct switches.
5. Pause, resize and adjust controls. Input should redraw without resuming
   animation. Resume, hide the tab for several seconds and verify that the
   scene skipped the hidden time. Block a scene module and try opening it.
   Check that the profile and other scenes remain usable and Back encounters
   no duplicate home entry.

Check keyboard navigation, reduced motion, portrait and landscape layouts,
and profile-only printing from an open scene. Verify one-finger dragging and
focused keyboard panning in Astrometry on real devices.
