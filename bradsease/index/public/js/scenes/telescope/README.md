# Astrometry · Telescope imaging

`index.js` exports `mount({ canvas, renderer, controls, signal, state,
invalidate, announce, paused })`. `renderer` is a `CanvasRenderingContext2D`;
`controls` is the shell's lower-center wrapping toolbar container.

The returned object implements `resize(width, height, pixelRatio)`,
`update(activeSeconds)`, `draw()`, `snapshot()`, `dispose()`,
`setPaused(boolean)`, and `escape()` (always `false`). The shell owns the
animation loop and must exclude hidden/paused wall time. Pass the initial
pause state at mount and call `setPaused` on subsequent changes.
`update` advances the SVG progress ring directly and requests an image draw
only at shutter closure. Input uses `invalidate` for paused redraws.

Pan with a mouse or one-finger drag. With the canvas focused, arrow keys pan;
Shift + arrows move farther. Coalesced pointer samples preserve turns and
reversals throughout each exposure. The centered toolbar contains only the
exposure and detector-noise sliders, with the progress ring around the aperture.
Phone-motion aiming is not used: no motion APIs, permissions, listeners or
sensor timers are accessed.

Pause freezes capture time and progress while noise strength remains adjustable.
Manual camera adjustments made while paused are deferred until resume; the held
image stays unchanged until the next shutter close. Hidden time is excluded and
the manual-input clock is rebased on return. Snapshots are JSON-compatible and
preserve the camera, completed exposure, active path, pending duration, noise
setting and deterministic seed. No external assets, WebGL or Three.js are needed.

Sources with identical angular velocities share a sparse, time-integrated path
kernel; spacecraft with different velocities and all camera turns remain
independent. Every retained source uses the same normalized PSF and frame gain.
Only completed frames shorter than 1/30 second use a 320k-pixel detector budget
on large viewports, reducing faint-star counts first. Phone, default, and longer
captures keep their normal resolution. The budget is chosen at shutter closure,
never from a pending slider value, so the held image and capture history remain
unchanged. Grain buffers and image storage are reused, not repeated across
exposures.

From the repository root:

```sh
node --test tests/bradsease/telescope*.mjs
```

The tests cover cadence, adjoining endpoints, pending duration, short shutters,
common PSFs, camera reversals, detector noise, snapshots, progress, manual input,
coalesced touch history, hidden/paused timing, cleanup and absence of phone-motion
controls. Browser visual acceptance, phone performance and real touch/keyboard
checks remain release checks; deterministic tests do not replace them.
