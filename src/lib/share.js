import { validZone } from './format.js';

// Shareable pass link helpers.
// A share link encodes the observer location and the pass start time so a
// recipient sees the same pick: ?lat=<deg>&lon=<deg>&pass=<ISO>&loc=<name>

// Successive ISS passes are ~90 minutes apart, so a generous ±15 minute
// tolerance absorbs TLE drift between sharer and recipient without ever
// matching a neighboring pass.
export const PASS_MATCH_TOLERANCE_MS = 15 * 60 * 1000;

const MAX_LOCATION_NAME_LENGTH = 80;
const LIMITS = [0, 10, 20, 30, 45];

// Even a partial or invalid link can identify an observing site. Don't
// load analytics for those visits. Other views can report only the path.
export const analyticsPage = ({ origin, pathname, search }) => {
  const params = new URLSearchParams(search);
  if (['lat', 'lon', 'loc', 'zone', 'pass', 'min'].some(key => params.has(key))) return null;
  return origin + pathname;
};

// Placeholder names that carry no meaning for a recipient; omitted from
// links so the recipient's device resolves a real name instead.
const PLACEHOLDER_NAMES = new Set([
  'my location',
  'custom location',
  'custom coordinates',
  'shared location',
  'locating...'
]);

export const isPlaceholderName = (name) =>
  PLACEHOLDER_NAMES.has(String(name || '').trim().toLowerCase());

/**
 * Build the query params for a share link.
 * @param {{lat: number, lon: number}} observer
 * @param {{start: Date}} pass
 * @param {string} [locationName]
 * @param {{approximate?:boolean, minimum?:number}} [options]
 * @returns {URLSearchParams}
 */
export const buildShareParams = (observer, pass, locationName = '', options = {}) => {
  const params = new URLSearchParams();
  const digits = options.approximate ? 1 : 4;
  params.set('lat', observer.lat.toFixed(digits));
  params.set('lon', observer.lon.toFixed(digits));
  params.set('pass', pass.start.toISOString());
  if (LIMITS.includes(options.minimum)) params.set('min', options.minimum);
  if (validZone(observer.zone)) params.set('zone', observer.zone);
  const name = String(locationName).trim();
  if (name && !isPlaceholderName(name)) {
    params.set('loc', name.slice(0, MAX_LOCATION_NAME_LENGTH));
  }
  return params;
};

/**
 * Parse share params from a query string. Invalid or out-of-range values
 * are dropped rather than throwing, so a mangled link degrades gracefully.
 * @param {string} search - window.location.search (with or without '?')
 * @returns {{observer: {lat: number, lon: number}|null, passTime: Date|null, locationName: string, minimum?:number}}
 */
export const parseShareParams = (search) => {
  const params = new URLSearchParams(search);
  const result = { observer: null, passTime: null, locationName: '' };

  const lat = Number(params.get('lat')?.trim() || NaN);
  const lon = Number(params.get('lon')?.trim() || NaN);
  if (
    Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    Number.isFinite(lon) && lon >= -180 && lon <= 180
  ) {
    result.observer = { lat, lon };
    const zone = params.get('zone');
    if (validZone(zone)) result.observer.zone = zone;
    const limit = LIMITS.find(angle => String(angle) === params.get('min'));
    if (limit !== undefined) result.minimum = limit;
  }

  const passParam = params.get('pass');
  if (passParam) {
    const time = new Date(passParam);
    if (!Number.isNaN(time.getTime())) {
      result.passTime = time;
    }
  }

  const loc = String(params.get('loc') || '').trim();
  if (loc && !isPlaceholderName(loc)) {
    result.locationName = loc.slice(0, MAX_LOCATION_NAME_LENGTH);
  }

  return result;
};

/**
 * Find the pass a shared timestamp refers to. Matches when the target falls
 * within the pass window (± tolerance) and prefers the pass whose start time
 * is closest to the target.
 * @param {Array<{start: Date, end: Date}>} passes
 * @param {Date|null} targetTime
 * @param {number} [toleranceMs]
 * @returns {object|null}
 */
export const findSharedPass = (passes, targetTime, toleranceMs = PASS_MATCH_TOLERANCE_MS) => {
  if (!targetTime || Number.isNaN(targetTime.getTime())) return null;
  const target = targetTime.getTime();
  let best = null;
  let bestDelta = Infinity;
  for (const pass of passes) {
    const windowStart = pass.start.getTime() - toleranceMs;
    const windowEnd = pass.end.getTime() + toleranceMs;
    if (target < windowStart || target > windowEnd) continue;
    const delta = Math.abs(pass.start.getTime() - target);
    if (delta < bestDelta) {
      best = pass;
      bestDelta = delta;
    }
  }
  return best;
};

const shareLink = async (url, name, toast, native) => {
  if (native && navigator.share) {
    try {
      await navigator.share({ title: 'ISS pass details', text: name ? 'ISS pass over ' + name : 'ISS pass', url });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('Pass link copied');
  } catch {
    window.prompt('Copy this pass link', url);
  }
};

// Show the literal coordinates before they go into a link. Home, GPS,
// custom and geocoder labels stay off by default, including in share text.
export const sharePass = (pass, place, minimum, toast) => {
  const dialog = document.getElementById('share');
  const precision = document.getElementById('share-precision');
  const name = document.getElementById('share-name');
  const native = document.getElementById('share-native');
  const canName = !isPlaceholderName(place.name);
  precision.value = 'nearby';
  name.checked = canName && validZone(place.zone);
  name.closest('label').hidden = !canName;
  document.getElementById('share-label').textContent = place.name.slice(0, MAX_LOCATION_NAME_LENGTH);
  native.hidden = !navigator.share;
  let params;
  const describe = () => {
    const approximate = precision.value === 'nearby';
    params = buildShareParams(place, pass, name.checked ? place.name : '', { approximate, minimum });
    document.getElementById('share-point').textContent = params.get('lat') + '°, ' + params.get('lon') + '°';
    document.getElementById('share-hint').textContent = approximate
      ? 'Rounding to 0.1° can shift the predicted time or hide a low pass.'
      : 'Four decimal places can identify an individual building.';
  };
  const send = useNative => {
    const page = location.hash === '#sky' ? '#sky' : '#passes';
    const url = location.origin + location.pathname + '?' + params + page;
    dialog.close();
    shareLink(url, params.get('loc'), toast, useNative);
  };
  precision.onchange = name.onchange = describe;
  native.onclick = () => send(true);
  document.getElementById('share-copy').onclick = () => send(false);
  describe();
  dialog.showModal();
};
