# Brad Sease · Website specification

Introduce Brad Sease, make contact easy and let visitors explore his aerospace work.
This document defines the site's appearance and behavior. Update it alongside
visitor-facing changes. See the [site guide](../README.md) for implementation and tests.

## Visual language

Use **Twilight** sitewide, regardless of device theme. Use fine lines and soft
glows in artwork. Pair color with shape or contrast to signal state.

| Role       | Color     | Use                                            |
| ---------- | --------- | ---------------------------------------------- |
| Background | `#13162a` | Violet navy page background                    |
| Artwork    | `#0b0d1b` | Deeper navy behind gallery previews and scenes |
| Heading    | `#f5f5ff` | Names and headings                             |
| Text       | `#d2d7fa` | Body text and contact icons                    |
| Muted      | `#b6bddd` | Secondary text                                 |
| Accent     | `#a6afff` | Periwinkle focus rings and active controls     |
| Amber      | `#ffcf8e` | Targets and selected orbits                    |

Use Lato Bold for headings, system sans-serif for gallery descriptions and
Merriweather Light for prose.

Use the Lucide orbit icon in periwinkle (`#a6afff`) on a transparent
background for the favicon.

## Profile and gallery

Center a circular portrait, **Brad Sease, PhD**, **Aerospace Engineer** and five
contact links (email, ResearchGate, GitHub, LinkedIn and Keybase) against a still
star field above Earth's glowing horizon. Keep the profile and contacts usable
without JavaScript. Print only the profile, even from an open scene.

Scroll down or select the down arrow at the bottom center of the profile to
reach the **Experience** gallery. Each full-width row pairs an icon, name and
one-sentence description with a scene preview. The up arrow or Escape returns
to the profile. Moving between sections leaves browser history unchanged.

## Experiences in gallery order

### Control (`#gnc`)

Watch a 3D spacecraft turn to point its instrument at Earth, the Sun or a star.
Targets cycle every six seconds. Select a target manually and orbit the camera
to inspect the maneuver. Adjust gain, damping and remaining Y-axis control
to explore overshoot, settling and actuator failure.
Show the command as a dashed line and the instrument ray as a solid beam.
Indicate lock only after stable alignment on all three axes.

Keep the scene and controls free of visible text. Use line icons for target
buttons and sliders, with an accessible name for each control.

### Astrometry (`#telescope`)

Use a simulated telescope to spot satellites crossing a field of stars.
Adjust exposure and detector noise to reveal faint trails. Pan manually without
motion sensors. Longer exposures lengthen trails and blur stars during a pan.
Hold each image while the aperture ring tracks the next exposure.
Start exposures back to back, applying duration changes at the next shutter
opening. Adjusting noise while paused reveals or obscures faint tracks in place.

Keep the scene and controls free of visible text. Use an aperture icon for
exposure and a dotted icon for noise. Give both sliders accessible names.

### Missions (`#missions`)

Rotate a 3D atlas of real missions across LEO, GEO, Moon and Sun–Earth L2 views.
Keep name labels stationary as spacecraft move. Selecting a name highlights
the orbit and shows a short description and orbital measurements. Show the
forecast date during L2 playback. Use the [documented models and data](missions/README.md)
and retain texture credits.

## Shared interaction

- Fill the viewport. Move the gallery icons beside Home at upper left and mark
  the active scene. Place Play/Pause at upper right and controls at bottom center.
- Preserve the full canvas interaction area, pixel density and antialiasing
  when skipping empty margins or reusing a stationary background. Check the
  edges of the instrument beam, orbit paths and markers after rotation and resize.
- Focus the canvas on entry. Support dragging with a mouse or one finger
  and arrow keys when the canvas has focus.
  Pause freezes time while controls remain usable. Hidden time never advances
  a scene. With reduced motion, skip transitions and start paused.
- Update the URL to match the active scene. From any scene opened via the
  gallery, one press of the browser's Back button returns focus to the
  original gallery row, even after several scene switches.
- Escape follows the same return path but closes open mission details first.
  For direct scene links, Back and Escape return to the profile. The Home
  button always opens the profile.
- Restore each scene's settings, view and progress when revisited. Reloading
  the page resets them. If a scene fails to open, announce the failure and
  return to the original gallery row or profile.

## Acceptance checks

Compare the site with the [desktop and phone screenshots](references/README.md).
Refresh the affected pairs when the design changes.

- Check desktop and phone layouts in both orientations and at 768 and 769 px.
  Keep controls clear of artwork and screen cutouts, with button targets at
  least 44 × 44 CSS pixels. Aim for 60 fps on desktop and 30 on phones.
- Verify keyboard and touch navigation, visible focus, accessible names,
  selected states, slider values, announcements and reduced motion.
- Verify all display assets load locally and the profile and Astrometry work
  without WebGL. Test printing, direct links, scene switching and failed launches.
  Unknown paths return HTTP 404 with a working link home.
