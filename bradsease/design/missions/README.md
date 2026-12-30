# Missions · Orbital atlas

See the [website specification](../README.md) for interaction requirements.
Start the [local preview](../../README.md#local-preview) and open
[Missions](http://127.0.0.1:8080/#missions) with WebGL 2 enabled.

## Earth and Moon

Each view uses one linear scale for all distances. Marker sizes and callouts
are enlarged for legibility. Lines show the orbit planes and moving dots show
the vehicles. A dashed equator marks the reference plane in the LEO
and lunar views. The views run at different accelerated rates.

LEO, GOES and LRO use nominal circular orbits and Keplerian periods. Inclination is
measured from the body's equator. The Earth radius is 6,378.137 km and the
lunar radius is 1,737.4 km. The examples represent different mission phases.
They omit precession, altitude decay, eccentricity and station keeping. Initial
angles and lighting are illustrative. The years in the captions are launch
dates.

| Mission             |       Altitude | Inclination | Reference                                                                                                                                          |
| ------------------- | -------------: | ----------: | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aqua                |         705 km |       98.2° | [NASA spacecraft specifications](https://science.nasa.gov/mission/aqua/about-aqua-spacecraft-and-instruments/)                                     |
| Aura                |         705 km |       98.2° | [NASA Aura](https://science.nasa.gov/mission/aura/about-aura/)                                                                                     |
| Terra               |         705 km |       98.2° | [NASA Terra](https://terra.nasa.gov/about), [orbital drift history](https://ntrs.nasa.gov/citations/20250000522)                                   |
| JPSS-1              |         824 km |       98.7° | [NASA CLIMCAPS user guide](https://docserver.gesdisc.eosdis.nasa.gov/public/project/Sounder/CLIMCAPS_V2_L2_README.pdf#page=8)                      |
| ICESat-2            |         496 km |         92° | [NASA ICESat-2 technical description](https://icesat-2.gsfc.nasa.gov/sites/default/files/page_files/ICESat2_ATL22_ATBD_r002.pdf#page=17)           |
| GOES-16 and GOES-17 |      35,786 km |          0° | [NOAA operational longitudes](https://www.nesdis.noaa.gov/news/geostationary-operational-environmental-satellite-goes-east-and-west-visualization) |
| TDRS-13             | 35,786 km mean |       3.53° | [CelesTrak GP elements](https://celestrak.org/NORAD/elements/gp.php?CATNR=42915&FORMAT=CSV)                                                        |
| LRO                 |          50 km |         90° | [NASA original mapping orbit](https://science.nasa.gov/svs/lro-ground-track/)                                                                      |

The original [A-Train design](https://assets.science.nasa.gov/content/dam/science/missions/a-train/publications/A-TrainFactSheet.pdf#page=3)
places Aura about 15 minutes behind Aqua with eight minutes of local time
separation. Terra's 10:30 descending crossing sets its node relative to
Aqua's 13:30 ascending crossing. The Earth-fixed GEO view shows the historical
GOES East and West slots at 75.2° W and 137° W. The two GOES spacecraft share
one equatorial ring.

TDRS-13 (NORAD 42915) is part of NASA’s Tracking and Data Relay Satellite System.
Its [archived track](../../index/src/scenes/missions/tdrs13.ts) uses the TDRS-13 samples from commit `a839970`,
which also contains the source elements and SGP4 generator. The atlas replays
one sidereal day starting at 00:00 UTC on December 27, 2026. Positions are
interpolated between samples in an inertial frame aligned with Greenwich at
the start. The GEO view applies Earth's rotation to all three paths. The
caption reports mean altitude and the catalog inclination for this snapshot.

## Sun–Earth L2

[forecast.ts](../../index/src/scenes/missions/forecast.ts) contains daily geometric positions from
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
coverage over time. The atlas uses the checked-in snapshot. Run `npm run build` after updating it.

Run `node --test tests/bradsease/atlas-orbits.mjs` for geometry and forecast
checks. See [texture credits](../../index/public/js/scenes/missions/textures/credits.txt) for Solar System Scope
licensing and [data.ts](../../index/src/scenes/missions/data.ts) for the mission sources.
