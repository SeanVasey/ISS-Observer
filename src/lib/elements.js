import { computePosition, getSatrec } from './orbit.js';
import { load, save } from './storage.js';

const CACHE_KEY = 'iss-orbit-v2';
const CHECK_KEY = 'iss-orbit-last-check';
const HOUR = 3600000;
const LOCAL_SOURCE = 'Imported orbit file';
export const MAX_FILE_SIZE = 64 * 1024;
export const REFRESH_INTERVAL = 12 * HOUR;
export const MIN_INTERVAL = 2 * HOUR;
export const MAX_AGE = 7 * 24 * HOUR;
export const GP_URL = 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=CSV';

// CelesTrak NORAD 25544. The first visit still works if both feeds fail.
// Old elements may only be used for clearly labeled historical playback.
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

// The single-object GP query returns a header and one ISS record. Restrict
// the parser to this dialect rather than interpreting arbitrary CSV files.
export const parseGP = csv => {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length !== 2) throw new Error('Expected one ISS record');
  const [keys, values] = lines.map(line => line.split(',').map(s => s.trim().replace(/^"(.*)"$/, '$1')));
  if (keys.length !== values.length || new Set(keys).size !== keys.length) throw new Error('Malformed GP data');
  return Object.fromEntries(keys.map((key, i) => [key, values[i]]));
};

const validEpoch = value => {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z?$/.test(value)) return false;
  // Date.parse normalizes some impossible dates, including February 30.
  const time = Date.parse(value.slice(0, 19) + 'Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 19) === value.slice(0, 19);
};

const numeric = value => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(String(value))
  && Number.isFinite(Number(value));

const validGP = row => {
  const fields = ['MEAN_MOTION', 'ECCENTRICITY', 'INCLINATION', 'RA_OF_ASC_NODE',
    'ARG_OF_PERICENTER', 'MEAN_ANOMALY', 'BSTAR', 'MEAN_MOTION_DOT', 'MEAN_MOTION_DDOT', 'REV_AT_EPOCH'];
  return String(row?.NORAD_CAT_ID) === '25544' && row.OBJECT_ID === '1998-067A' &&
    (!row.REF_FRAME || row.REF_FRAME === 'TEME') && (!row.TIME_SYSTEM || row.TIME_SYSTEM === 'UTC') &&
    validEpoch(row.EPOCH) && fields.every(key => numeric(row[key])) &&
    ['RA_OF_ASC_NODE', 'ARG_OF_PERICENTER', 'MEAN_ANOMALY'].every(key => +row[key] >= 0 && +row[key] < 360) &&
    Number.isSafeInteger(+row.REV_AT_EPOCH) && +row.REV_AT_EPOCH >= 0 &&
    +row.MEAN_MOTION > 14 && +row.MEAN_MOTION < 17 &&
    +row.INCLINATION > 50 && +row.INCLINATION < 53 &&
    +row.ECCENTRICITY >= 0 && +row.ECCENTRICITY < 0.02;
};

export const readElements = (raw, source, now = Date.now()) => {
  const tle = Array.isArray(raw);
  if (tle && (raw.length !== 3 || raw.some(line => typeof line !== 'string'))) {
    throw new Error('Expected an ISS name and two element lines');
  }
  const data = tle ? raw.map(line => line.trimEnd()) : raw;
  if (tle ? !validLine(data[1], '1 25544U') || !validLine(data[2], '2 25544 ') : !validGP(data)) {
    throw new Error('Invalid ISS elements');
  }
  const satrec = getSatrec(data);
  const epoch = Math.round((satrec.jdsatepoch - 2440587.5) * 86400000);
  if (!Number.isFinite(epoch)) throw new Error('Bad epoch');
  const demo = Math.abs(now - epoch) > MAX_AGE;
  const position = computePosition(satrec, new Date(epoch));
  if (!position || !(position.altitude > 200 && position.altitude < 600)) {
    throw new Error('Unusable ISS elements');
  }
  let revolution = Number(tle ? data[2].slice(63, 68) : data.REV_AT_EPOCH);
  // The TLE field is only five digits. NASA recorded the ISS's 100,000th
  // orbit on May 16, 2016. Some GP data retains this five-digit rollover.
  if (epoch >= Date.UTC(2016, 4, 16) && revolution < 100000) revolution += 100000;
  if (!Number.isSafeInteger(revolution) || revolution < 0 || !Number.isFinite(position.phase)) {
    throw new Error('Invalid revolution count or phase');
  }
  const phase = position.phase;
  return { data, source, imported: source === LOCAL_SOURCE, format: tle ? 'TLE' : 'OMM CSV', satrec, epoch, demo, revolution, phase };
};

// The same orbit can arrive as either CSV or TLE. A new provider name
// alone should not trigger a second pass search or reset Sky view.
export const sameOrbit = (a, b) => a.epoch === b.epoch &&
  ['no', 'mo', 'argpo', 'nodeo', 'ecco', 'inclo', 'bstar', 'ndot', 'nddot']
    .every(key => a.satrec[key] === b.satrec[key]);

const cached = () => {
  const record = load(CACHE_KEY) || load('iss-tle-cache-v1');
  if (!record) return null;
  try {
    const { source, timestamp } = record;
    const saved = readElements(record.data || record.tle, source || 'Cached elements');
    const age = Date.now() - timestamp;
    return { ...saved, checked: timestamp, cached: true, fresh: !saved.demo && age >= 0 && age < REFRESH_INTERVAL };
  } catch {
    return null;
  }
};

export const initialElements = () => {
  const bundled = readElements(snapshot, 'Bundled CelesTrak snapshot');
  const saved = cached();
  if (saved && (saved.epoch >= bundled.epoch || (bundled.demo && !saved.demo))
      && saved.epoch <= Date.now() + 24 * HOUR) return saved;
  return bundled;
};

const remember = next => {
  const { data, source } = next;
  const checked = Date.now();
  const persisted = save(CACHE_KEY, { data, source, timestamp: checked });
  return { ...next, checked, persisted };
};

const canReplace = (next, current, saved) => !next.demo && next.epoch <= Date.now() + 24 * HOUR &&
  (current.demo || current.epoch <= next.epoch) && (!saved || saved.demo || saved.epoch <= next.epoch);

// A field site can receive a single ISS record on removable media. Use the
// exact same validation as the providers without recording a network check.
export const importElements = (text, current) => {
  if (!text || text.length > MAX_FILE_SIZE) throw new Error('Invalid file size');
  const lines = text.trim().split(/\r?\n/);
  const raw = lines[0].includes('NORAD_CAT_ID') ? parseGP(text)
    : lines.length === 2 ? ['ISS (ZARYA)', ...lines] : lines;
  const next = readElements(raw, LOCAL_SOURCE);
  if (!canReplace(next, current, cached())) throw new Error('Unusable epoch');
  return remember(next);
};

const providers = [
  {
    name: 'CelesTrak',
    url: GP_URL,
    parse: async response => parseGP(await response.text())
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

let lastCheck, inFlight;

export const refreshStatus = () => {
  const saved = load(CHECK_KEY);
  let last = !lastCheck || saved?.time > lastCheck.time ? saved : lastCheck;
  if (!last) {
    const existing = load(CACHE_KEY) || load('iss-tle-cache-v1');
    if (Number.isFinite(existing?.timestamp) && existing.source !== LOCAL_SOURCE) last = { time: existing.timestamp };
  }
  const elapsed = Date.now() - last?.time;
  const remaining = elapsed >= 0 ? Math.max(0, MIN_INTERVAL - elapsed) : 0;
  return { remaining, issue: last?.issue, time: last?.time };
};

const check = async (current, manual) => {
  const { remaining, issue, time } = refreshStatus();
  const saved = cached();
  if (remaining > 0) {
    return saved && !saved.demo && saved.checked >= time && saved.epoch >= current.epoch
      ? { ...saved, reused: true } : null;
  }
  if (globalThis.navigator?.onLine === false) return null;
  // Record the attempt before fetching, including in storage-free sessions.
  // A CelesTrak HTTP error pauses further automatic requests to that service.
  const blocked = issue && !manual;
  lastCheck = { time: Date.now(), issue: blocked ? issue : null };
  save(CHECK_KEY, lastCheck);
  for (const provider of blocked ? providers.slice(1) : providers) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const url = provider === providers[0] && globalThis.VASEY_CONFIG?.elementsUrl || provider.url;
      const response = await fetch(url, { signal: controller.signal, referrerPolicy: 'no-referrer' });
      if (response.status !== 200) {
        if (provider === providers[0]) {
          lastCheck.issue = 'CelesTrak HTTP ' + response.status;
          save(CHECK_KEY, lastCheck);
        }
        continue;
      }
      const source = provider === providers[0] && globalThis.VASEY_CONFIG?.elementsUrl
        ? 'Configured GP mirror' : provider.name;
      const next = readElements(await provider.parse(response), source);
      if (canReplace(next, current, cached())) return remember(next);
    } catch {
      // Blocked, malformed or timed out. Try the next independent source.
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
};

export const refreshElements = (current, manual = false) => {
  if (!inFlight) {
    const run = () => check(current, manual);
    const locks = globalThis.navigator?.locks;
    const pending = locks ? locks.request('iss-orbit-refresh', run).catch(run) : run();
    inFlight = pending.finally(() => { inFlight = null; });
  }
  return inFlight;
};
