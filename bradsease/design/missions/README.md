# Orbital atlas

Run `python3 bradsease/design/missions/serve.py` from the repository root,
then visit [the preview](http://localhost:8001/). The server listens on all
IPv4 interfaces for internal review. Stop it with Ctrl+C. It replaces the
third experience in a temporary copy of the portfolio. The published site
stays unchanged. The preview needs WebGL 2 and loads all assets locally.

Choose LEO, GEO, Moon or L2. Drag the scene or use arrow keys with the
canvas focused to inspect the geometry. Select a name to highlight a path.
Escape closes the detail first, then returns to the profile. Pause freezes
the clock while keeping camera controls available. The L2 forecast date
advances automatically during playback.

## Earth and Moon

Each view uses one linear scale for all distances. Marker sizes and callouts
are enlarged for legibility. Lines show the orbit planes and moving dots show
the vehicles. A dashed equator marks the reference plane in the LEO
and lunar views. The views run at different accelerated rates.

The LEO, GOES and LRO models use nominal circular orbits and Keplerian periods. Inclination is
measured from the body's equator. The Earth radius is 6,378.137 km and the
lunar radius is 1,737.4 km. The examples represent different mission phases.
They omit precession, altitude decay, eccentricity and station keeping. Initial
angles and lighting are illustrative. The years in the captions are launch
dates.

| Mission | Altitude | Inclination | Reference |
| --- | ---: | ---: | --- |
| Aqua | 705 km | 98.2° | [NASA spacecraft specifications](https://science.nasa.gov/mission/aqua/about-aqua-spacecraft-and-instruments/) |
| Aura | 705 km | 98.2° | [NASA Aura](https://science.nasa.gov/mission/aura/about-aura/) |
| Terra | 705 km | 98.2° | [NASA Terra](https://terra.nasa.gov/about), [orbital drift history](https://ntrs.nasa.gov/citations/20250000522) |
| JPSS-1 | 824 km | 98.7° | [NASA CLIMCAPS user guide](https://docserver.gesdisc.eosdis.nasa.gov/public/project/Sounder/CLIMCAPS_V2_L2_README.pdf#page=8) |
| ICESat-2 | 496 km | 92° | [NASA ICESat-2 technical description](https://icesat-2.gsfc.nasa.gov/sites/default/files/page_files/ICESat2_ATL22_ATBD_r002.pdf#page=17) |
| GOES-16 and GOES-17 | 35,786 km | 0° | [NOAA operational longitudes](https://www.nesdis.noaa.gov/news/geostationary-operational-environmental-satellite-goes-east-and-west-visualization) |
| LRO | 50 km | 90° | [NASA original mapping orbit](https://science.nasa.gov/svs/lro-ground-track/) |

The original [A-Train design](https://assets.science.nasa.gov/content/dam/science/missions/a-train/publications/A-TrainFactSheet.pdf#page=3)
places Aura about 15 minutes behind Aqua with eight minutes of local time
separation. Terra's 10:30 descending crossing sets its node relative to
Aqua's 13:30 ascending crossing. The Earth-fixed GEO view shows the historical
GOES East and West slots at 75.2° W and 137° W. The two GOES spacecraft share
one equatorial ring.

## Tracking and Data Relay Satellites

GEO also shows all eight TDRS spacecraft marked operational (+) in the
[CelesTrak satellite catalog](https://celestrak.org/pub/satcat.csv) on
December 27, 2026. These are TDRS-3, -5, -6, -7, -8, -11, -12 and -13.
This selection uses [catalog status](https://celestrak.org/satcat/status.php)
for each spacecraft. [NASA’s 2025 summary](https://www.nasa.gov/missions/tdrs/tracking-and-data-relay-satellite-tdrs-generations-of-spacecraft/)
gave an earlier count of seven. The catalog does not establish which relays
were handling traffic at any particular time.

[tdrs.csv](tdrs.csv) contains the matching [CelesTrak GP records](https://celestrak.org/NORAD/elements/gp.php?GROUP=tdrss&FORMAT=csv)
with launch dates and status codes joined by NORAD ID. [tdrs.py](tdrs.py)
uses SGP4 to propagate each set of elements for one sidereal day starting
at 00:00 UTC on December 27. It rotates the TEME positions to align the
initial frame with Greenwich using GMST. The atlas rotates the entire set
of orbits together as Earth turns and repeats this snapshot.

Each line shows a sampled path in space. The dots show the vehicles relative
to Earth. Select a name to isolate its track and see the catalog inclination,
NORAD ID, simulated altitude above the reference sphere, geocentric latitude
and longitude. The readouts interpolate direction and radius between samples.
They are intended for illustration and use no live telemetry.

Run `uv run bradsease/design/missions/tdrs.py` to regenerate [tdrs.js](tdrs.js)
from the archived records. The preview runs without Python packages or
network requests to CelesTrak.

## Sun–Earth L2

[forecast.js](forecast.js) contains daily geometric positions from
[JPL Horizons](https://ssd.jpl.nasa.gov/horizons/app.html), retrieved
December 26, 2026. These are predictions for February 1, 2027 through
February 1, 2028, sampled at midnight TDB. This interval lies inside both
missions' long-range forecasts. The animation interpolates between samples
and restarts at the first date without connecting the endpoints.

[horizons.py](horizons.py) queries Webb (−170), Roman (−211) and Earth (399)
relative to the Sun–Earth–Moon barycenter L2 point (SEMB-L2, 32). Each
sample is rotated into a common frame defined by the heliocentric state of
the Earth–Moon barycenter (3). X points away from the Sun, Z follows the
orbital angular momentum, and Y completes the right-handed frame. The
dashed line connects Earth to L2. The selected telescope reports its distance
from L2 in this frame. No fixed orbital inclination or circular period is
assumed for either telescope.

To regenerate the data, run `python3 bradsease/design/missions/horizons.py`
with Python 3.12+ and network access. Horizons revises its forecasts and
coverage over time. The preview uses the checked-in snapshot.

Run `node --test tests/bradsease/atlas-orbits.mjs` for geometry and forecast
checks. See [texture credits](textures/credits.txt) for Solar System Scope
licensing and [data.js](data.js) for the mission sources.
