import { wrap } from './projection.js';

const normalize = text => text.normalize('NFD').toLowerCase()
  .replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/[,\s-]+/g, ' ').trim();

export const validLocation = place => Number.isFinite(place?.lat) && Math.abs(place.lat) <= 90 &&
  Number.isFinite(place?.lon) && Math.abs(place.lon) <= 180;

export const coordinatePair = text => {
  const pair = text.match(/^\s*([+-]?\d+(?:\.\d+)?)\s*[,;]\s*([+-]?\d+(?:\.\d+)?)\s*$/);
  if (!pair) return null;
  const place = { lat: Number(pair[1]), lon: Number(pair[2]) };
  return validLocation(place) ? place : null;
};

// This is a short-distance approximation for nearby place labels only.
// Wrap longitude before comparing places on opposite sides of the date line.
export const distanceSquared = (a, b) => (a.lat - b.lat) ** 2 +
  (wrap(a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) ** 2;

export const nearest = (point, places, radius = 0.18) => {
  let distance = radius ** 2;
  let result;
  for (const place of places) {
    if (Math.abs(place.lat - point.lat) > radius) continue;
    const d = distanceSquared(point, place);
    if (d < distance) {
      distance = d;
      result = place;
    }
  }
  return result;
};

export const city = (name, area, lat, lon, zone) => ({
  name: name + ', ' + area, lat, lon, zone, key: normalize(name), area: normalize(area)
});

export const unpackPlaces = ({ labels, rows }) => rows.map(([name, lat, lon, region, zone]) =>
  city(name, labels[region], lat / 10000, lon / 10000, labels[zone]));

export const searchPlaces = (text, places, fallback = []) => {
  const query = normalize(text)
    .replace(/ (usa?|u\.s\.)$/, ' united states').replace(/ (uk|gb)$/, ' united kingdom');
  if (query.length < 2) return [];
  const exact = [], prefix = [];
  const matches = source => {
    for (const place of source) {
      if (place.key === query) exact.push(place);
      else if (place.key.startsWith(query)) prefix.push(place);
      else if (query.startsWith(place.key + ' ') && place.area.includes(query.slice(place.key.length + 1))) {
        exact.push(place);
      }
    }
  };
  matches(places);
  matches(fallback);
  const result = [];
  for (const point of [...exact, ...prefix]) {
    if (result.some(p => p.key === point.key && distanceSquared(p, point) < 0.08)) continue;
    result.push(point);
    if (result.length === 5) break;
  }
  return result;
};
