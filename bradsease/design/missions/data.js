import { relays } from './tdrs.js';

function relayMission({ number, norad, year }) {
  const ocean = [5, 11].includes(number) ? 'Pacific' : [7, 8].includes(number) ? 'Indian' : 'Atlantic';
  const generation = number <= 7 ? 'first' : number === 8 ? 'second' : 'third';
  return {
    name: `TDRS-${number}`, title: `Tracking and Data Relay Satellite ${number}`,
    year, orbit: 'Geosynchronous',
    text: `This ${generation}-generation satellite relays signals between spacecraft and ground stations from above the ${ocean} Ocean.`,
    norad, url: 'https://www.nasa.gov/mission/tracking-and-data-relay-satellites/',
  };
}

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
  ...Object.fromEntries(Object.entries(relays).map(([id, relay]) => [id, relayMission(relay)])),
  goes16: {
    name: 'GOES-16', title: 'GOES East', year: '2016', orbit: 'Geostationary',
    text: 'From 75.2° W, GOES-16 tracked Atlantic hurricanes and lightning across the eastern United States.',
    url: 'https://www.nesdis.noaa.gov/news/geostationary-operational-environmental-satellite-goes-east-and-west-visualization',
  },
  goes17: {
    name: 'GOES-17', title: 'GOES West', year: '2018', orbit: 'Geostationary',
    text: 'From 137° W, GOES-17 watched Pacific storm systems, wildfire smoke and fog along the West Coast.',
    url: 'https://www.nesdis.noaa.gov/news/geostationary-operational-environmental-satellite-goes-east-and-west-visualization',
  },
  aura: {
    name: 'Aura', title: 'Earth Observing System · Aura', year: '2004', orbit: 'LEO',
    text: 'Aura measured ozone and trace gases to track air pollution and changes in the protective ozone layer.',
    url: 'https://science.nasa.gov/mission/aura/about-aura/',
  },
  jpss: {
    name: 'JPSS-1', title: 'Joint Polar Satellite System · NOAA-20', year: '2017', orbit: 'LEO',
    text: 'NOAA-20 measures atmospheric temperature and moisture on each pass to improve weather forecasts.',
    url: 'https://www.nasa.gov/news-release/nasa-launches-noaa-weather-satellite-aboard-united-launch-alliance-rocket-to-improve-forecasts/',
  },
  aqua: {
    name: 'Aqua', title: 'Earth Observing System · Aqua', year: '2002', orbit: 'LEO',
    text: 'Aqua follows water through the Earth system, from evaporation over warm oceans to clouds, rain, snow and sea ice.',
    url: 'https://science.nasa.gov/mission/aqua/',
  },
  terra: {
    name: 'Terra', title: 'Earth Observing System · Terra', year: '1999', orbit: 'LEO',
    text: 'Five instruments aboard Terra measure how land, oceans and the atmosphere interact, recording changes from seasonal vegetation to spreading wildfires.',
    url: 'https://science.nasa.gov/kids/earth/mission-terra/',
  },
  lro: {
    name: 'LRO', title: 'Lunar Reconnaissance Orbiter', year: '2009', orbit: 'Lunar polar orbit',
    text: 'LRO maps craters, ridges and permanently shadowed regions in fine detail, helping scientists identify safe places to land on the Moon.',
    url: 'https://science.nasa.gov/mission/lro/',
  },
  ice: {
    name: 'ICESat-2', title: 'Ice, Cloud, and Land Elevation Satellite 2', year: '2018', orbit: 'LEO',
    text: 'By timing the return of green laser pulses, ICESat-2 measures the height of ice sheets, sea ice and forest canopies.',
    url: 'https://science.nasa.gov/mission/icesat-2/',
  },
};
