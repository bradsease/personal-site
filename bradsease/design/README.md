# Brad Sease · Interactive portfolio specification

**Approved for development.** This document defines the first release. Use the [Twilight overview](views.webp) for visual direction and the [motion mockup](mockup.html) for interaction timing. Where they differ, follow the written requirements.

**Selected design: Twilight across the homepage and all three experiences.** GNC and Modeling & Simulation use Three.js for 3D rendering. Telescope Imaging uses Canvas 2D. The scenes stay visual and use icon-only controls.

![Twilight color study: homepage, GNC composition, telescope exposure and orbital access window](views.webp)

The [color viewer](palettes.html) opens on Twilight. The motion mockup retains the earlier blue palette, a single-axis GNC sketch and a canvas projection of the globe. Both Three.js scenes remain to be built. Keep these review files outside `index/public`.

These are design studies outside the published site. The profile and contact icons are visual references in the motion mockup. The public homepage keeps its working links. The original three scenarios use synthetic data. The [Orbital Atlas](missions/README.md) documents its mission sources and modeling assumptions separately.

## Experience navigation study

Open the [navigation study](navigation.html) directly. Scroll or select the arrow at the horizon to reach **Experience**. The three rows are **Control** (`#gnc`), **Astrometry** (`#telescope`) and **Missions** (`#missions`). Choosing a row moves the icons into the upper-left scene switcher. The other two homepage concepts remain available for comparison.

Missions replaces the orbit simulation in this study. Choose LEO, GEO, Moon or L2 and select a mission name. Switching scenes preserves the selected view and mission. Escape closes a mission detail first, then returns to the original gallery row. Home goes straight to the profile. The study uses stills and leaves browser history alone.

The three JPEGs in `missions/` and `../index/public/images/missions.jpg` are paused atlas renders with interactive labels added by the study. Earth and Moon textures by [Solar System Scope](https://www.solarsystemscope.com/textures/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [texture credits](../index/public/js/scenes/missions/textures/credits.txt) for rendering changes and the [atlas instructions](missions/README.md) for live playback.

The homepage builds the gallery and switcher from the same experience registry. Scrolling stays on the homepage. Choosing a row opens the existing scene fragment, and switching scenes replaces that history entry so Back can return to the gallery in one step. Direct scene links still return to the profile. Escape closes an open mission detail before exiting. See the [site guide](../README.md) for the current implementation. The original specification below describes the earlier launch buttons and station-access simulation.

## Twilight palette

Use the same color roles for the homepage, controls and scene artwork. The color viewer pairs **Twilight** on the homepage with **Iris** for buttons and scenes.

- **Homepage:** violet navy `#13162a`, heading `#f5f5ff`, role `#b6bddd`, contact icons `#d2d7fa`.
- **Launch buttons:** `#12172b` surface with a subtle `#333668` glow, `#41496b` border and `#d9deff` icons.
- **Scenes:** deep navy `#0b0d1b` with a soft violet `#202346` falloff. Use periwinkle `#a6afff` for focus, active controls, pointing rays and orbit lines. Reserve amber `#ffcf8e` for targets and access opportunities.
- **Geometry:** use pale edges, flat facets and fine lines. Pair color with shape: dashed command versus solid beam, heavier access arc plus a live link. Keep the Earth's rim softly lit.

## One interaction across three scales

Keep the current centered portrait, name, role and five contact links. Add three outlined buttons below the links in a separate row: spacecraft, star trails and orbit. The visitor starts by choosing **what to look at**. Each view then shows one effect they can change: settling, exposure or contact.

- **Enter.** Move the same three icons into the upper left over roughly 340 ms. Fade the profile away, reveal the scene across the viewport and place Home first in the row. Keep the selected icon framed. No browser fullscreen request.
- **Explore.** Keep Pause/Play at upper right and scene controls at lower center, outside the subject. Use the same positions on phones, respecting cutouts and the home indicator. GNC's sliders wrap to a second row. Keep button targets at least 44 × 44 CSS pixels.
- **Return.** Home and Escape restore the profile and focus the last tile. During placement, Escape first cancels the preview. In production, browser Back should also exit the scene. Switching directly between scenes should keep each scene's settings in memory until the page reloads.
- **No visible copy in scenes.** Use icon buttons, real range inputs and immediate visual responses. Provide accessible names, pressed states, keyboard focus rings and brief nonvisual state changes such as “Earth lock” or “Contact acquired.” Start paused with reduced motion and skip the navigation animation.

## Scene designs

### 1. GNC · Three-dimensional spacecraft pointing

Open mid-slew above a curved Earth. Follow the spacecraft in orbit with a Three.js `PerspectiveCamera` in a close, three-quarter view. Keep the camera independent of body rotation so visitors see the instrument turn toward them and away, the panels foreshorten and the bus obscure parts of the far wing. Group the bus, panels and instrument under one spacecraft transform driven by the three-axis controller. Use flat shading and restrained rim light.

Cycle through Earth, Sun and star pointing about every six seconds. Place the targets in different directions in 3D so the sequence shows pitch, yaw and roll. Selecting a target starts a new maneuver immediately and restarts the dwell timer. Project the dashed command line, target reticle and solid instrument ray through the same camera as the spacecraft. Change the reticle when the controller achieves lock.

The rising curve adjusts proportional gain; the decaying wave adjusts damping. Try high gain with low damping, then increase damping and repeat the same target change. The visitor should see overshoot give way to a clean capture without a plot or numerical readout.

**Production model:** Track attitude with a unit quaternion and angular velocity about all three body axes. Define each commanded attitude with a pointing direction and a secondary reference to constrain roll. Apply the two sliders to a three-axis proportional–derivative controller using the shortest rotation to the target and the relative angular rate. Integrate at a fixed timestep with torque and rate limits. Require small 3D attitude error and low relative angular rate for a short dwell before declaring lock. Apparent alignment on the screen alone is insufficient.

### 2. Telescope Imaging · Exposure and sensor noise

Open on a grainy star field crossed by a few fine streaks. Stars and satellites are unresolved point sources with the same soft, near-white profile. At short exposures a satellite looks like a star moving across the field. At longer exposures its motion draws a thin line of even brightness with equally soft ends. Avoid a bright leading dot, tapered tail or satellite-specific glow.

Give each spacecraft its own apparent brightness and a gradual light curve. At the opening exposure, include a bright track and a faint one near the noise floor. Allow dim satellites to disappear into the grain and reappear as they brighten. Apply the same noise to all sources, with no minimum satellite visibility or tracking markers. The mockup uses illustrative changes in magnitude between frames and keeps brightness uniform within each streak.

**Capture cadence:** Show the last completed exposure while the next one accumulates. Replace the whole image, including grain, only when the shutter closes. Use consecutive exposures with zero dead time: the final time and camera offset of one capture are the starting conditions of the next. At constant velocity on a steady camera, adjacent tracks meet at one endpoint. A 250 ms exposure gives four images per second; a one-second exposure gives one image per second and four times the trail length.

Record mouse, touch and tilt offsets throughout each exposure. Blur stars along that path, including turns and reversals, and add each satellite's own motion to the same path. The first fully stationary exposure returns stars to points. Keep the controls responsive between captures.

- **Exposure slider:** use the aperture icon. Longer exposures slow the image cadence and lengthen the trails. Apply changes at the next shutter opening without interrupting the current capture. For exposure times shorter than a display refresh, show one contiguous exposure per refresh and slow simulated time to avoid skipping segments.
- **Exposure progress:** surround the aperture icon with a small, thin periwinkle ring. Fill clockwise from 12 o'clock using elapsed time divided by the active exposure duration. Animate the ring independently of the held image. Freeze on pause, resume in place and restart at each shutter opening. For exposures that finish in a single display refresh, keep the ring full to avoid flicker. Expose progress to assistive technology without visible numbers or labels.
- **Dotted slider:** adjust sensor noise independently, from a clean image at zero through visible fine grain (36% by default) to a noisy exposure that obscures faint stars and satellites. Bright trails should remain legible.

Apply noise to the image before drawing the reticle and controls. Keep it in detector coordinates so grain never streaks with the stars. The mockup generates one tiled grain sample per exposure. Pause freezes the current capture and its progress while allowing adjustments to the displayed grain strength. For production, combine signal-dependent shot noise with a low background of read noise, with the slider scaling their combined effect.

**Production model:** Generate a seeded field and independent angular velocities for the spacecraft. Keep a short history of camera offsets. Integrate the same point spread function for every source along its apparent path during the exposure, weighting equal time intervals equally. Apply one shared brightness scale to the frame. Account for screen rotation, sensor jitter and angle wrap. Request orientation access only on a tap of the phone icon. If permission is unavailable, denied or yields no readings, keep drag and arrow keys usable. Remove sensor listeners on exit.

### 3. Modeling & Simulation · Build a pass

Open with one spacecraft and **one starter station** already in contact, so the meaning of the link is visible immediately. The heavier amber section of a track marks where access is possible. A straight station–spacecraft line appears only during contact. Fade the far-side track and hide objects behind the globe.

- **Camera:** drag Earth or empty space with a mouse or one finger to orbit the camera, even while paused or editing. Allow a full turn in longitude and pole-to-pole movement in latitude. Keep Earth centered at a constant scale. Opening, changing or closing a panel, adding or deleting objects and undoing an action all preserve the view. With the canvas focused, arrow keys rotate the camera; use Shift + arrows during placement.
- **Ground station:** select dish-plus, rotate to the desired hemisphere, then tap the highlighted surface to place a station. Releasing a camera drag never places a station. Keyboard users move the reticle with arrows and confirm with Enter.
- **Orbit controls:** show RAAN and inclination only while adding a new spacecraft. Confirm, cancel or Escape restores the compact toolbar. Viewing existing tracks and placing ground stations leave both sliders hidden. Confirmed spacecraft keep their chosen angles.
- **RAAN (0–360°):** rotate the orbital plane about Earth's polar axis. Measure the right ascension of the ascending node eastward in the equatorial plane from a fixed inertial reference. Wrap 360° to the same orientation as 0°.
- **Inclination (0–180°):** tilt the plane about the line of nodes. At 90° the orbit is polar; values above 90° give retrograde motion. At equatorial inclinations (0° or 180°) the ascending node is undefined; retain the chosen reference angle for subsequent tilts. Both sliders use icons, whole-degree steps and accessible degree values.
- **Spacecraft:** select spacecraft-plus to preview a new circular orbit. Dim existing tracks and ring the new vehicle. Adjust RAAN and inclination, then drag the ringed spacecraft or tap a visible point on its orbit to choose the starting position. Arrow keys step along the orbit. A drag that starts away from the ring rotates the camera and preserves the chosen orbital phase. Keep altitude preset.
- **Preview and confirm:** recalculate amber access arcs and the proposed link as the visitor moves the vehicle, even while paused. Keep the preview stationary until the visitor selects the checkmark or presses Enter. Start at the chosen position at the current simulation time. The × button or Escape discards the preview without changing history.
- **Existing spacecraft:** tap a visible vehicle or activate it with the keyboard to reopen the bottom panel. Ring that vehicle and highlight its orbit. Show close and trash icons only; the orbit sliders stay exclusive to creation. Tapping another vehicle switches the selection. Close or Escape leaves the scenario unchanged. Trash removes the selected vehicle, track and links, including for the starter spacecraft. Ground stations remain available even with no spacecraft.
- **Undo:** reverse the last addition or deletion. Restore a deleted vehicle with its original orbit and phase advanced to the current simulation time. Begin with limits of five vehicles and eight stations to keep passes legible.

**3D view:** Render a spherical Earth, orbit paths, vehicles, stations and links in one Three.js scene. Orbit an `OrthographicCamera` about Earth's center with zoom and pan disabled. Set the frustum on entry and viewport resize only, reserving room for the largest orbit, drag handle and expanded controls. Use `Raycaster` from the current camera to intersect the placement reticle with the globe, convert the nearest hit to Earth-fixed coordinates and ignore misses. Use depth testing for occlusion. Camera motion changes only the projection; keep station coordinates, orbital elements, phase and access calculations independent of the view.

**Production model:** Use circular orbits. Transform the in-plane position by inclination and RAAN before camera projection. Apply the same transformed coordinates to the vehicle, track, placement preview and access calculations. Recompute access on every slider change, including while paused. For each pair, test the station-to-vehicle vector against the local horizon independently of camera visibility. Sample forward over one orbit and refine crossings to draw the access arcs. Use the same elevation threshold for the live link. Defer additional orbital elements, catalogs and persistent scenarios.

## Development handoff

### 1. Shared foundation and integration

One owner maintains the homepage, shared code, registry, library files and cross-scene tests. Start in `bradsease/index/public`. Keep native ES modules, local assets and the existing static deployment. No mission data, external APIs or new server routes are required.

- Extend `index.html` and `css/site.css` with Twilight colors, SVG controls, the shared viewport and a local module entry point. Preserve all five contact links, keyboard access and print behavior. Keep the profile usable without JavaScript and while a scene loads.
- Generate both navigation states from one registry. Use `#gnc`, `#telescope` and `#simulation`. Push one history entry on launch and replace it on scene switches so Back returns home. A missing entry, unavailable renderer or failed import returns safely to the profile.
- Pin one local Three.js release, record the version and license, and provide the rendering and lifecycle interfaces below. Update `bradsease/README.md` and scope the JavaScript and controls changes in `tests/test_static_sites.py` to Brad's homepage and its local modules. Retain the protections for the 404 page and sibling sites.
- **Ready for scene integration:** verify that a minimal Three.js scene and a Canvas 2D scene can be mounted, paused, resized, switched and removed. Demonstrate that the homepage and telescope load without fetching Three.js.

### 2. Independent scene assignments

Each owner works in the assigned scene folder and its own tests. Simulation logic and deterministic tests can start immediately. Use the shared interface for browser integration; coordinate shared changes with the foundation owner.

- **GNC · `scenes/gnc/`:** deliver the three-axis controller, pointing targets, 3D spacecraft and camera. Demonstrate overshoot, damping, roll-only motion and lock detection.
- **Telescope Imaging · `scenes/telescope/`:** deliver discrete exposures, camera motion, sensor noise, brightness variation, progress ring and opt-in tilt. Demonstrate consecutive frames with joined streak endpoints and a held image while the ring advances.
- **Modeling & Simulation · `scenes/simulation/`:** deliver the 3D globe, orbits, access calculations, placement, selection, deletion and undo. Demonstrate fixed framing through edits, independent camera rotation and creation-only RAAN and inclination controls.

### 3. Review and release

Each assignment includes reproducible test instructions, desktop and phone captures, and any unverified device behavior. The integration owner runs the release checks below, including `python3 -B -m unittest discover -s tests -v` from the repository root. Verify one module can be removed without disrupting the others. Enable completed scenes individually through the registry.

Before release, test tilt on physical iOS and Android devices over HTTPS. Give the working site to a first-time visitor without a walkthrough. Ask them to switch targets, reduce oscillation, lengthen trails, reduce grain, position a satellite for contact and return home. Use any hesitation to refine the visual cues.

### Module boundary

Use native ES modules served alongside the existing static files. The prototype combines the drawings in one file for review. For production:

```text
index/public/js/
  main.js                profile, navigation, history, focus and active scene
  registry.js            ordered { id, accessibleName, icon, renderer, load } entries
  shared/                clock, sizing, Twilight colors and controls
  shared/three.js        WebGL renderer lifecycle and shared material helpers
  vendor/three/          pinned local Three.js ES modules and license
  scenes/gnc/            3D meshes, camera, attitude dynamics and target sequence
  scenes/telescope/      sources, exposure, detector noise and orientation input
  scenes/simulation/     orbits, access, placement previews and globe rendering
```

Each `load` dynamically imports one scene. Its `mount({ canvas, renderer, controls, signal, state, invalidate })` returns `resize`, `update`, `draw`, `snapshot` and `dispose`. The registry selects the rendering backend:

- **Three.js:** Load the local library on first entry to either 3D scene. The shell owns one `WebGLRenderer` backed by WebGL 2. Reuse its canvas and renderer when switching directly between GNC and Modeling & Simulation. Each module owns its `Scene`, camera, simulation state and scene-specific resources. Dispose of outgoing geometry, materials and textures on every switch. Reset renderer settings between scenes and release the renderer when leaving 3D.
- **Canvas 2D:** Give Telescope Imaging a separate canvas and 2D context. Opening the homepage or telescope alone must not fetch Three.js or require WebGL.

The shell owns the only animation loop. Call `resize(width, height, pixelRatio)` with CSS pixel dimensions and a capped pixel ratio. Pass active elapsed seconds to `update(dt)`; it returns whether the scene needs `draw()`. The telescope can advance its SVG ring without redrawing the image. `invalidate()` requests a redraw after input or resize, even when paused. Exclude paused and hidden time from the next update.

On switch, save `snapshot()` in memory by scene ID, abort the scene's listeners, call `dispose()` and clear its controls. Restore plain scenario values on remount. Discard stale imports if the visitor switches quickly. Modules never import one another. Adding an experience takes a folder and a registry entry.

### Release checks

- Check phone portrait and landscape, 768/769 px, desktop, touch, keyboard, reduced motion, print, browser Back and direct links. Test permission granted, denied and unavailable over HTTPS.
- Check Twilight against the selected stills on home, launch, scene switches and return. Verify focus and selected states remain clear against the artwork.
- Open each 3D scene first in a fresh session. Switch repeatedly between them and confirm one renderer, correct camera framing and stable GPU resource counts. Verify both work independently with the other entry removed. With WebGL 2 unavailable, confirm the profile and telescope still work.
- Run the GNC target cycle with the camera held steady relative to the orbit. Verify tilt through the viewing plane, changing panel silhouettes and correct depth occlusion. A flat image rotating on screen fails this check. Test a roll-only command, apparent screen alignment with residual 3D error, overshoot at low damping and stability at slider extremes.
- Check that a star and satellite of equal brightness look identical at zero relative motion. With grain off, reversing a constant-speed path should yield the same streak. Pause the opening frame and raise the noise until the faint track blends into the background. Lower it to recover the track in place. Verify that pause freezes both the grain sample and satellite brightness, and that controls remain crisp at maximum noise.
- Compare consecutive exposures with a steady camera and during a pan. Verify the image stays fixed between shutter closures, trail endpoints join across frames and changing the exposure mid-capture creates no gap. A pan out and back within one capture should still produce blur. Check that cadence changes affect only the telescope.
- Check that the ring is half full halfway through an exposure, freezes on pause and restarts when the image changes. Moving the slider mid-exposure should affect the next sweep only.
- Try placement with mouse, touch and keyboard. Confirm the new vehicle starts at the preview position after a delay, cancel leaves the scene unchanged and undo removes one confirmed addition. Delete a vehicle other than the last one added, undo the deletion and check the other vehicles retain their orbits. Test deleting the final spacecraft and adding a new one. Verify a station directly below a spacecraft has access while one on the opposite hemisphere does not. Check that arcs and live links agree at rise and set.
- Check RAAN wraparound at 0°/360°, equatorial, polar and retrograde orbits, and constant orbital radius through both slider ranges. Confirm sliders appear only in the new spacecraft preview, and that changing them updates the draft track and access arcs while paused without altering existing orbits.
- Pause and rotate to a different hemisphere. Check the globe's center and radius through preview, confirmation, cancellation, deletion and undo. Place a station, rotate it out of view and back and verify its location. Test that camera drags never move a draft satellite and that dragging its ring never rotates the camera.
- Target 60 fps on desktop and 30 fps on a representative phone. Cap pixel density, cache static geometry and reduce faint star counts first. Stop animation while hidden or paused; redraw on input. Verify no sensor listeners, canvases or running clocks accumulate after repeated switches.
- Keep all rendering assets local. Run the repository's Python tests plus browser checks for scene behavior. No server changes are required for fragment links.

**Mockup limits:** The controller, star trails, globe and orbits are illustrative approximations. The mockup restarts each scene on entry, uses Home/Escape for return and leaves real-device tilt calibration, history integration and the separate module files to production.
