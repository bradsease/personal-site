# Control · Spacecraft pointing (GNC)

`index.js` exports `mount` and uses shared canvas, control and Three.js helpers. The shell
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

## Y-axis actuator fault variant

The warning-triangle range controls **remaining body-Y actuator authority**:
0–100%, in whole-percent steps, with 100% nominal. `yEffectiveness` is saved in
plain snapshots; snapshots from before this variant default to 100%.

At each fixed step, the unchanged PD controller first applies its original
vector torque limit. Only then is delivered Y torque multiplied by
`yEffectiveness / 100`. Both Y pointing torque and Y damping are affected; X/Z
delivered torque is unchanged. At 100%, the nominal integration equations are
bit-for-bit equivalent. At 0%, Y torque is cut, **not existing angular rate**.
The original rate limiter, quaternion integration and physical lock/dwell
criteria remain active. A fault alone does not fabricate loss of a genuine
stationary lock; actual residual error or motion prevents capture.

The icon is a pale outlined warning triangle at nominal, not an active warning.
Reduced authority fills it warm coral with a dark contrasting exclamation
mark: the change is both shape/fill and color. The native input reports percent
remaining and normal / partial failure / total loss through `aria-valuetext`.
While paused, the setting, icon and range fill respond immediately, but motion
changes only after playback resumes. On phones the fault sits beside the three
target buttons, with gain/damping below, preserving the two-row toolbar and
matching DOM/keyboard focus order.
At 540–680px landscape widths the same controls use a compact, intrinsic-width
single row with 72px range tracks and unchanged 44px hit heights. Narrow portrait
keeps the two-row layout.

**Short demo:** pause the opening maneuver, lower remaining control to 0%, and
resume. Notice the unrecovered Y motion and incomplete pointing. Restore 100%
and select the same target again to compare normal capture. Try an intermediate
value to see reduced authority rather than an instantaneous freeze. Switching
away and back preserves the fault setting and independently preserves the view.

## Camera orbit

- Drag anywhere on the canvas with the primary mouse button or one finger.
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

The surface, atmosphere and grid retain their original detail. Resize limits
their index buffers to the region that could be visible from any point on the
camera orbit. When the camera stays still, a noninteractive canvas holds one
full-resolution rendering of the globe and stars. Orbit and resize immediately
restore direct 3D rendering until the camera settles. The spacecraft, guides
and instrument beam always share a live depth buffer.

Reticle and dial always face the current camera. If rotation would put a command
reticle outside the safe frame, its display distance shortens along the same
unchanged world-space command ray. This is a display adjustment only; the
commanded attitude, 3D lock thresholds and instrument boresight remain unchanged.
No geometry attributes are reallocated while orbiting or animating.

Resize caches the actual toolbar top relative to the canvas, including safe-area
offsets and any wrapping, with 12px clearance. Both command reticles and a
rotation-invariant spacecraft bound fit above that boundary. Original framing
is retained when it fits; otherwise only the required extra camera distance is
added. A scoped `ResizeObserver` handles toolbar reveal/reflow and disconnects on
exit. Draw, playback and dragging never query DOM layout.

## Reproducible checks

From the repository root:

```sh
node --test tests/bradsease/gnc*.mjs tests/bradsease/three-rendering.mjs
```

Tests cover three-axis and roll-only capture, shortest quaternion rotation,
overshoot versus damping, bounded extremes, dwell/relative-rate lock,
display-cadence independence, target timing and snapshots. Scene tests load the
real pinned Three.js module with a minimal DOM and renderer spy: they check 3D
meshes/depth flags, body-independent camera, physical boresight, native controls,
pause, mouse/touch/cancel/capture, keyboard/reset, snapshots/resize, all-around
views, safe reticles, distant-globe clearance and disposal. They do not substitute for WebGL
rasterization acceptance.

Fault regressions additionally compare 100% against the original nominal
integration equations, verify post-limit single-axis scaling (including
damping and saturation), zero-torque momentum, partial failure/recovery,
bounded extremes, legacy snapshots, accessible warning states, paused input,
range fills, focus order and scene cleanup.
Landscape regressions include 600×350 and 640×360, 540–680px boundaries,
bottom safe insets, unexpected toolbar wrapping, arbitrary camera/body rotations
and verification that animation/input incur no layout reads.

## Browser acceptance remaining

- Check framing on desktop and phones in portrait and landscape.
- Mouse and one-finger orbit while playing, paused and reduced-motion paused;
  full horizontal turns, pitch limits, Home/double-click/double-tap resets.
- Orbit toward and away from Earth: spacecraft stays visible, stars surround
  every view, and reticles stay above controls without changing lock.
- Hold camera steady while cycling: panels must foreshorten, instrument point
  toward/away from camera, and the bus hide the far wing.
- High response / low damping, then high damping with the same repeated target.
- Fault control at 100%, partial authority and 0%; restore normal capture,
  verify coral-filled warning/contrasting `!`, keyboard operation and the
  unchanged two-row phone toolbar without wing/reticle overlap.
- WebGL depth occlusion, line/reticle legibility and the softly lit Earth rim.
- Keyboard ranges/buttons, touch, reduced-motion startup, focus, safe areas and
  controls clear of the subject.
- Repeated Control ↔ Missions ↔ home switches with stable GPU resource counts,
  correct snapshot restoration, browser Back and Escape.
- Desktop/phone frame-rate checks. No physical-device acceptance is claimed.
