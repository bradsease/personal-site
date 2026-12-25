# Telescope Imaging

`index.js` exports `mount({ canvas, renderer, controls, signal, state,
invalidate, announce, paused })`. `renderer` is a `CanvasRenderingContext2D`;
`controls` is the shell's lower-center wrapping toolbar container.

The returned object implements `resize(width, height, pixelRatio)`,
`update(activeSeconds)`, `draw()`, `snapshot()`, `dispose()`,
`setPaused(boolean)`, and `escape()` (always `false`). The shell owns the
animation loop and must exclude hidden/paused wall time. Call `setPaused`
when the shared pause state changes, including reduced-motion startup.
`update` advances the SVG progress ring directly and requests an image draw
only at shutter closure. Input uses `invalidate` for paused redraws.

Snapshots are JSON-compatible and preserve the completed exposure, active
capture, pending duration, camera path, noise setting, and deterministic seed.
Tilt permission and sensor calibration deliberately do not survive unmount.
Tilt access is requested only from the phone button. Drag and arrow keys work
without a sensor. No external assets, WebGL, or Three.js are required.

Sources with identical angular velocities share a sparse, time-integrated path
kernel; spacecraft with different velocities and all camera turns remain
independent. Every retained source uses the same normalized PSF and frame gain.
Only completed frames shorter than 1/30 second use a 320k-pixel detector budget
on large viewports, reducing faint-star counts first. Phone, default, and longer
captures keep their normal resolution. The budget is chosen at shutter closure,
never from a pending slider value, so the held image and capture history remain
unchanged. Grain buffers and image storage are reused, not repeated across
exposures. Hidden sensor readings cannot enqueue wall-time delays.

From the repository root:

```sh
node --test tests/bradsease/telescope*.mjs
```

The tests cover cadence, adjoining endpoints, pending exposure duration, short
shutters, reversed PSFs, camera reversals, noise samples, plain snapshots,
progress, pause, input, permissions, screen rotation, and cleanup. Browser
visual acceptance, phone performance, and physical iOS/Android tilt over HTTPS
remain integration/release checks; the deterministic tests do not replace them.
