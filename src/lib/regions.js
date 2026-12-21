import { feature } from 'topojson-client';
import countries from '../assets/borders.json' with { type: 'json' };
import seas from '../assets/marine.json' with { type: 'json' };

const region = (name, rings) => {
  const box = { west: 180, south: 90, east: -180, north: -90 };
  for (const [lon, lat] of rings[0]) {
    box.west = Math.min(box.west, lon);
    box.east = Math.max(box.east, lon);
    box.south = Math.min(box.south, lat);
    box.north = Math.max(box.north, lat);
  }
  return { ...box, name, rings };
};

const land = () => feature(countries, countries.objects.countries).features.flatMap(item => {
  const { type, coordinates } = item.geometry;
  const polygons = type === 'Polygon' ? [coordinates] : coordinates;
  return polygons.map(rings => region(item.properties.name, rings));
});

let regions;

// The rings in these two datasets are already split at the antimeridian.
// Test exterior and interior rings together so holes exclude the point.
const contains = ({ lat, lon }, polygon) => {
  if (lat < polygon.south || lat > polygon.north || lon < polygon.west || lon > polygon.east) return false;
  let inside = false;
  for (const ring of polygon.rings) {
    let [x1, y1] = ring.at(-1);
    for (const [x2, y2] of ring) {
      if ((y1 > lat) !== (y2 > lat) && lon < x1 + (lat - y1) * (x2 - x1) / (y2 - y1)) inside = !inside;
      x1 = x2;
      y1 = y2;
    }
  }
  return inside;
};

export const groundRegion = point => {
  regions ??= [...land(), ...seas.map(([name, ring]) => region(name, [ring]))];
  return regions.find(area => contains(point, area))?.name || 'Open water';
};
