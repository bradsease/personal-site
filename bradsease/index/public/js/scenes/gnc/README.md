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
only with the selected target or a camera change requiring a shorter indicator.
The instrument ray retains 3D depth and a subtle
volumetric glow; target cues remain readable over the Earth surface.

## Camera orbit

- Drag anywhere on the canvas with the primary mouse button or one finger.
  Drag-right/down and arrow-key directions match the simulation experience.
  Horizontal orbit is unrestricted; pitch stops at ±80° to avoid camera flips.
- With the canvas focused, arrows orbit by 7.5° (Shift doubles the step). Home,
  double-click, or two short nearby taps restore the original view. No zoom,
  pan, inertia, additional controls or scene-local animation loop is introduced.
- Orbit and reset work immediately while playing, paused or reduced-motion
  paused. They do not touch attitude, rate, lock, target, gains or cycle time.
- `snapshot().view` contains plain `{ yaw, pitch }` radians. Resize and scene
  remount preserve it, and old snapshots without a view use the exact original
  camera position/orientation and framing.
- Pointer capture is released on up, cancel, lost capture, blur, resize, reset
  and disposal. Secondary pointers and non-primary mouse buttons do not orbit.
  Canvas focus, accessible instructions, grab/grabbing cursors and touch action
  are scoped to the mount; previous canvas attributes/styles are restored on
  exit, including an abort during a drag.

Earth is a distant world-fixed background sphere, not camera-attached artwork.
A homothety about the default camera preserves the default limb projection and
atmospheric falloff exactly while putting the entire globe beyond all
camera-to-spacecraft sight lines. Camera orbit therefore shows genuine parallax
without entering Earth or hiding the spacecraft behind it. Resizing reframes
this background against the default view, never against the user's azimuth.
The seeded star field surrounds the entire scene.

Reticle and dial always face the current camera. If rotation would put a command
reticle outside the safe frame, its display distance shortens along the same
unchanged world-space command ray. This is a display adjustment only; the
commanded attitude, 3D lock thresholds and instrument boresight remain unchanged.
No geometry attributes are reallocated while orbiting or animating.

## Reproducible checks

From the repository root:

```sh
node --test tests/bradsease/gnc*.mjs
```

Tests cover three-axis and roll-only capture, shortest quaternion rotation,
overshoot versus damping, bounded extremes, dwell/relative-rate lock,
display-cadence independence, target timing and snapshots. Scene tests load the
real pinned Three.js module with a minimal DOM and renderer spy: they check 3D
meshes/depth flags, body-independent camera, physical boresight, native controls,
pause, mouse/touch/cancel/capture, keyboard/reset, snapshots/resize, all-around
views, safe reticles, distant-globe clearance and disposal. They do not substitute for WebGL
rasterization acceptance.

## Browser acceptance remaining

- Desktop and portrait/landscape phone captures against `design/views.webp`.
- Mouse and one-finger orbit while playing, paused and reduced-motion paused;
  full horizontal turns, pitch limits, Home/double-click/double-tap resets.
- Orbit toward and away from Earth: spacecraft stays visible, stars surround
  every view, and reticles stay above controls without changing lock.
- Hold camera steady while cycling: panels must foreshorten, instrument point
  toward/away from camera, and the bus hide the far wing.
- High response / low damping, then high damping with the same repeated target.
- WebGL depth occlusion, line/reticle legibility and the softly lit Earth rim.
- Keyboard ranges/buttons, touch, reduced-motion startup, focus, safe areas and
  controls clear of the subject.
- Repeated GNC ↔ simulation ↔ home switches with stable GPU resource counts,
  correct snapshot restoration, browser Back and Escape.
- Desktop/phone frame-rate checks. No physical-device acceptance is claimed.
