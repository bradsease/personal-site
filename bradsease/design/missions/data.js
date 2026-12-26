// Mission facts and source links are shared by the three studies.
export const missions = {
  webb: {
    name: 'JWST', title: 'James Webb Space Telescope', year: '2021', orbit: 'Sun–Earth L2',
    text: 'Eighteen gold-coated mirrors work together to collect infrared light from distant galaxies, newborn stars and planets beyond our solar system.',
    url: 'https://science.nasa.gov/mission/webb/fact-sheet/',
  },
  roman: {
    name: 'Roman', title: 'Nancy Grace Roman Space Telescope', year: '2026', orbit: 'Sun–Earth L2',
    text: 'Roman surveys huge stretches of sky in infrared light. Its wide field of view lets astronomers map galaxies and look for planets around distant stars.',
    url: 'https://science.nasa.gov/mission/roman-space-telescope/',
  },
  tdrss: {
    name: 'TDRSS', title: 'Tracking and Data Relay Satellite System', year: '1983–2017', orbit: 'Geosynchronous',
    text: 'A network of relay satellites keeps spacecraft in touch with the ground, even when they fly beyond the horizon of the nearest receiving station.',
    url: 'https://www.nasa.gov/missions/tdrs/tracking-and-data-relay-satellite-tdrs-generations-of-spacecraft/',
  },
  goes: {
    name: 'GOES-16 & 17', title: 'Geostationary Operational Environmental Satellites', year: '2016 & 2018', orbit: 'Geostationary',
    text: 'From fixed viewpoints over the equator, the two weather satellites tracked hurricanes, lightning and fast-moving storms across the Americas.',
    url: 'https://science.nasa.gov/mission/goes/',
  },
  jpss: {
    name: 'JPSS-1', title: 'Joint Polar Satellite System · NOAA-20', year: '2017', orbit: 'Low Earth orbit',
    text: 'With each pass over the poles, NOAA-20 collects another strip of weather data. Measurements of temperature and moisture feed global forecasts.',
    url: 'https://www.nasa.gov/news-release/nasa-launches-noaa-weather-satellite-aboard-united-launch-alliance-rocket-to-improve-forecasts/',
  },
  aqua: {
    name: 'Aqua', title: 'Earth Observing System · Aqua', year: '2002', orbit: 'Low Earth orbit',
    text: 'Aqua follows water through the Earth system, from evaporation over warm oceans to clouds, rain, snow and sea ice.',
    url: 'https://science.nasa.gov/mission/aqua/',
  },
  terra: {
    name: 'Terra', title: 'Earth Observing System · Terra', year: '1999', orbit: 'Low Earth orbit',
    text: 'Five instruments aboard Terra measure how land, oceans and the atmosphere interact, recording changes from seasonal vegetation to spreading wildfires.',
    url: 'https://science.nasa.gov/kids/earth/mission-terra/',
  },
  lro: {
    name: 'LRO', title: 'Lunar Reconnaissance Orbiter', year: '2009', orbit: 'Lunar polar orbit',
    text: 'LRO maps craters, ridges and permanently shadowed regions in fine detail, helping scientists identify safe places to land on the Moon.',
    url: 'https://science.nasa.gov/mission/lro/',
  },
  ice: {
    name: 'ICESat-2', title: 'Ice, Cloud, and Land Elevation Satellite 2', year: '2018', orbit: 'Low Earth orbit',
    text: 'By timing the return of green laser pulses, ICESat-2 measures the height of ice sheets, sea ice and forest canopies.',
    url: 'https://science.nasa.gov/mission/icesat-2/',
  },
};
export const ids = Object.keys(missions);
