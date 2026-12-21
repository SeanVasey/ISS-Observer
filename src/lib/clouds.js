import { load, save } from './storage.js';

const CACHE_KEY = 'observer-clouds';
const HOUR = 3600000;
const provider = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';

// Round before building the URL or the cache key. Never send an observer
// name, street-level coordinates, pass information or the link query.
export const forecastCell = ({ lat, lon }) => [lat, lon].map(value => Number(value.toFixed(1)).toFixed(1));

export const forecastSeries = (data, now) => {
  const { meta, timeseries } = data?.properties || {};
  const issued = Date.parse(meta?.updated_at);
  if (meta?.units?.cloud_area_fraction !== '%' || !Array.isArray(timeseries) ||
      !Number.isFinite(issued) || issued > now + HOUR || now - issued > 18 * HOUR) return null;
  const points = [];
  for (const row of timeseries) {
    const time = Date.parse(row?.time);
    const cover = row?.data?.instant?.details?.cloud_area_fraction;
    if (!Number.isFinite(time) || time < now - 4 * HOUR || time > now + 80 * HOUR) continue;
    if (Number.isFinite(cover) && cover >= 0 && cover <= 100) points.push({ time, cover: Math.round(cover) });
  }
  return points.length ? { issued, points } : null;
};

// Use a real model sample instead of interpolating a fictitious cloud
// field. Later forecast days can have six-hour spacing.
export const cloudAt = (forecast, when) => {
  let best = null, nearest = Infinity;
  if (!Array.isArray(forecast?.points)) return null;
  for (const point of forecast.points) {
    const distance = Math.abs(when - point?.time);
    if (distance < nearest && distance <= 3 * HOUR && Number.isFinite(point?.time) &&
        Number.isInteger(point.cover) && point.cover >= 0 && point.cover <= 100) {
      best = point;
      nearest = distance;
    }
  }
  return best;
};

let memory = {};
const records = () => ({ ...memory, ...load(CACHE_KEY) });
const store = (cell, record) => {
  const entries = records();
  for (const key of Object.keys(entries)) {
    if (!(entries[key]?.expires > Date.now())) delete entries[key];
  }
  entries[cell] = record;
  if (!save(CACHE_KEY, entries)) memory = entries;
};

export const savedForecast = cell => {
  const record = records()[cell];
  if (!record || !(record.expires > Date.now()) || record.checked > Date.now()) return null;
  return record;
};

const request = async cell => {
  const hit = savedForecast(cell);
  if (hit) return hit;
  if (globalThis.navigator?.onLine === false) return null;
  const [lat, lon] = cell;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  const checked = Date.now();
  try {
    const response = await fetch(provider + '?lat=' + lat + '&lon=' + lon, {
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal
    });
    // MET Norway asks for at least 3 hours outside the Nordic region.
    const expires = Math.max(checked + 3 * HOUR, Date.parse(response.headers.get('Expires')) || 0);
    const series = response.ok && forecastSeries(await response.json(), checked);
    const entry = { checked, expires, ...series };
    store(cell, entry);
    return entry;
  } catch {
    store(cell, { checked, expires: checked + 5 * 60000 });
    return null;
  } finally {
    clearTimeout(timer);
  }
};

// A single explicit check covers every pass. The lock prevents simultaneous
// requests from multiple tabs that use the same rounded point.
export const fetchForecast = cell => {
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request('iss-clouds-' + cell, () => request(cell)) : request(cell);
};
