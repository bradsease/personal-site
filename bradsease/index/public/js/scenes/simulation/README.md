# Modeling & Simulation

`index.js` exports `mount(options)` using the shared Three.js namespace and renderer.
The shell owns rendering cadence, pause, sizing, navigation and the polite live region.
`escape()` consumes placement/selection cancellation first; `setPaused(boolean)` also
guards standalone updates. `snapshot()` contains JSON-safe scenario values and camera
angles, including undo history. Unconfirmed edits are deliberately not persisted.

The synthetic model uses a unit-radius, nonrotating Earth, circular orbits at
1.48 Earth radii, a 160-second illustrative period and a shared five-degree
minimum elevation. The +Y axis is north, and increasing eastward RAAN runs from
+X toward −Z in Three.js's right-handed coordinates. Geographic longitude uses
the same convention. The independent finite-difference angular momentum test
requires `(r × v) · +Y > 0` for prograde orbits. RAAN/inclination transforms feed all tracks, vehicles, previews and contact
calculations. Each station's rise/set crossings are sampled and bisected, then
overlapping access intervals are merged. Camera projection never enters access
calculations. Surface placement uses the current camera's nearest globe ray hit.

## Reproducible tests

From the repository root:

```sh
node --test tests/bradsease/simulation*.mjs
```

The model tests cover circular radius, angle conventions and wrap, retrograde
motion, contact boundaries, delayed confirmation, history, limits and restoration.
The scene tests use the actual local Three.js scene graph with a small DOM double:
no network, browser package or GPU is required. They cover paused input, fixed
framing at desktop/phone sizes, creation-only sliders, camera/handle drag separation,
station taps versus drags, selection, deletion, undo, poles and lifecycle cleanup.
They also independently check angular-momentum handedness, east-right geography,
opening contact composition, background-star depth, phone-scale arc/link widths,
keyboard recovery after missed surface hits, cancelled touch capture and draft-only
geometry replacement. Contact cylinders release their instanced GPU buffers.

Rendering uses a Gaussian outer atmospheric halo plus a lit inner rim. Marker,
vehicle, link and access widths have CSS-pixel minimums, without moving their
physical centers or changing the camera on editor transitions. Star positions lie
outside the camera radius; stars projected over the globe are behind its depth.
Active `update()` advances time only; the next `draw()` refreshes dynamic geometry
and projected native targets once.

Browser acceptance remains necessary for shader appearance, true depth occlusion,
native pointer capture/focus, responsive toolbar layout, safe-area insets, touch
on phones and stable renderer memory across repeated scene switches. Check the
release matrix in `bradsease/design/README.md`; deterministic tests are not a
substitute for those visual/device checks.
