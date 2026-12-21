import { computePosition, getSatrec } from './orbit.js';

const CACHE_KEY = 'iss-tle-cache-v1';
const HOUR = 3600000;
const CACHE_TTL = 12 * HOUR;
export const MAX_AGE = 7 * 24 * HOUR;

// CelesTrak NORAD 25544, 2026-12-20. Keep a first visit usable if both
// services are unavailable. Old elements are only used at their own epoch.
const snapshot = [
  'ISS (ZARYA)',
  '1 25544U 98067A   26354.54458139  .00003552  00000+0  70354-4 0  9996',
  '2 25544  51.6320  97.7367 0006902 149.1063 211.0333 15.49931960600645'
];

const validLine = (line, prefix) => {
  if (!line?.startsWith(prefix) || line.length !== 69) return false;
  const sum = [...line.slice(0, 68)].reduce(
    (total, c) => total + (c === '-' ? 1 : Number(c) || 0), 0
  );
  return String(sum % 10) === line[68];
};

export const readElements = (lines, source, now = Date.now()) => {
  const tle = lines.map(line => line.trimEnd());
  if (!validLine(tle[1], '1 25544U') || !validLine(tle[2], '2 25544 ')) {
    throw new Error('Invalid ISS elements');
  }
  const satrec = getSatrec(tle);
  const epoch = Math.round((satrec.jdsatepoch - 2440587.5) * 86400000);
  const demo = Math.abs(now - epoch) > MAX_AGE;
  const position = computePosition(satrec, new Date(demo ? epoch : now));
  if (!position || !(position.altitude > 200 && position.altitude < 600)) {
    throw new Error('Unusable ISS elements');
  }
  return { tle, source, satrec, epoch, demo, revolution: Number(tle[2].slice(63, 68)) };
};

export const initialElements = () => {
  const bundled = readElements(snapshot, 'Bundled CelesTrak snapshot');
  try {
    const cache = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (cache) {
      const saved = readElements(cache.tle, cache.source || 'Cached elements');
      if (saved.epoch >= bundled.epoch || bundled.demo && !saved.demo) {
        return { ...saved, cached: true, fresh: !saved.demo && Date.now() - cache.timestamp < CACHE_TTL };
      }
    }
  } catch {
    // Private browsing, damaged or obsolete cache.
  }
  return bundled;
};

const providers = [
  {
    name: 'CelesTrak',
    url: 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE',
    parse: async response => (await response.text()).trim().split(/\r?\n/)
  },
  {
    name: 'Where the ISS at?',
    url: 'https://api.wheretheiss.at/v1/satellites/25544/tles',
    parse: async response => {
      const { header, line1, line2 } = await response.json();
      return [header, line1, line2];
    }
  }
];

export const refreshElements = async current => {
  for (const provider of providers) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(provider.url, { signal: controller.signal });
      if (!response.ok) continue;
      const next = readElements(await provider.parse(response), provider.name);
      if (next.demo || (!current.demo && current.epoch > next.epoch)) continue;
      try {
        const { tle, source } = next;
        localStorage.setItem(CACHE_KEY, JSON.stringify({ tle, source, timestamp: Date.now() }));
      } catch {
        // Tracking still works without persistence.
      }
      return next;
    } catch {
      // Blocked, malformed or timed out. Try the next independent source.
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
};
