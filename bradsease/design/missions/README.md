# Mission studies

Run `python3 bradsease/design/missions/serve.py` from the repository root.
The preview process listens on all IPv4 interfaces for internal review.
Stop it with Ctrl+C. Each port opens directly at `#missions`. Home returns to
the profile and the third button launches that port’s study.

| Port | Study | Interaction |
| --- | --- | --- |
| 8001 | Orbit atlas | Choose Earth, Moon or L2. Drag the globe or use the arrow keys. Choose a mission name to highlight its track. Escape returns to the overview first. |
| 8002 | Spacecraft gallery | Pick a thumbnail, drag to rotate, zoom with the wheel or buttons and switch wireframe on or off. With the canvas focused, use left/right to change missions, up/down to tilt and +/− to zoom. |
| 8003 | Mission patches | Pick a patch to enlarge it. Use the arrows to browse, or Escape to return to the collection. Each detail links to NASA. |

The server makes temporary copies of the existing static portfolio, using the
same navigation, renderer, pause control, history, reduced motion and lifecycle.
Only the preview copies get a replacement third registry entry and a stylesheet.
The original site and deployment stay unchanged. Restart the preview to pick up
changes to the portfolio shell. Reload for changes to the existing study files.
WebGL 2 is required for the first two studies. The patch collection uses the
2D renderer and inline SVG illustrations.

## Content and limits

The studies use short mission labels and descriptions so visitors can identify
the work. They make no assumptions about Brad’s individual responsibilities.
The nine entries group GOES-16 and GOES-17 together and treat TDRSS as a network.
The dates refer to launches, including the range of TDRS launches. Mission
descriptions and NASA links are in [data.js](data.js).

The atlas shows orbital families with compressed distances, fixed callouts and
illustrative motion. It uses no telemetry. The meshes are original approximations
for recognition, with a representative vehicle for each grouped entry. The patch
artwork is original and unofficial. The atlas uses locally stored
[Earth and Moon textures](textures/credits.txt) by Solar System Scope under CC BY 4.0.
