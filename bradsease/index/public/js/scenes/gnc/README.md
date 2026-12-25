# GNC

`index.js` exports `mount` and uses only the shared Three.js namespace. The shell
owns renderer, clock, navigation, pause and canvas focus. No scene-local clock,
network fetch, external asset or animation loop is created.

`dynamics.js` is rendering-independent. Body-to-world unit quaternions and body
angular velocity drive one spacecraft group. The three target attitudes use a
boresight and secondary roll reference. The controller uses shortest-rotation
error, body-frame relative-rate damping, fixed 1/120 s integration, vector torque
and rate limits, and a 0.4 s continuous lock dwell. Lock requires attitude error
below 0.018 rad and relative rate below 0.035 rad/s.

Earth → Sun → star cycles every six active seconds. Any target click, including
the current target, immediately resets the command and cycle timer. Settings,
attitude, rate, fixed-step remainder and target timer survive scene switches in
plain snapshots. Pause freezes dynamics but leaves target and range inputs live.
Fine solar-cell lines share one cached geometry/draw call. All scene geometry,
materials, DOM controls and listeners are released by an idempotent `dispose`,
also connected to the supplied abort signal.

The opening is 0.32 rad from Earth capture, with ascending diagonal wings and
the optical barrel pointing down-right toward the viewer. The independent
camera fits a rotation-invariant spacecraft bound on resize; short landscape
viewports reserve extra clearance above the toolbar. A broad, finely gridded
globe and an analytical, color-correct atmospheric fade form the lower limb.
The command line's position and dash-distance buffers are persistent and change
only with the selected target. The instrument ray retains 3D depth and a subtle
volumetric glow; target cues remain readable over the Earth surface.

## Reproducible checks

From the repository root:

```sh
node --test tests/bradsease/gnc*.mjs
```

Tests cover three-axis and roll-only capture, shortest quaternion rotation,
overshoot versus damping, bounded extremes, dwell/relative-rate lock,
display-cadence independence, target timing and snapshots. Scene tests load the
real pinned Three.js module with a minimal DOM and renderer spy: they check 3D
meshes/depth flags, fixed camera, physical boresight, native controls, pause,
reticle state, phone framing and disposal. They do not substitute for WebGL
rasterization acceptance.

## Browser acceptance remaining

- Desktop and portrait/landscape phone captures against `design/views.webp`.
- Hold camera steady while cycling: panels must foreshorten, instrument point
  toward/away from camera, and the bus hide the far wing.
- High response / low damping, then high damping with the same repeated target.
- WebGL depth occlusion, line/reticle legibility and the softly lit Earth rim.
- Keyboard ranges/buttons, touch, reduced-motion startup, focus, safe areas and
  controls clear of the subject.
- Repeated GNC ↔ simulation ↔ home switches with stable GPU resource counts,
  correct snapshot restoration, browser Back and Escape.
- Desktop/phone frame-rate checks. No physical-device acceptance is claimed.
