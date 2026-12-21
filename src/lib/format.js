const compassPoints = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW'
];

export const toDegrees = (radians) => (radians * 180) / Math.PI;

export const toRadians = (degrees) => (degrees * Math.PI) / 180;

export const formatCoord = (value, positive, negative) => {
  const direction = value >= 0 ? positive : negative;
  return `${Math.abs(value).toFixed(2)}° ${direction}`;
};

export const formatAltitude = (km, units) => {
  if (units === 'imperial') {
    return `${(km * 0.621371).toFixed(1)} mi`;
  }
  return `${km.toFixed(1)} km`;
};

export const formatSpeed = (kmPerSec, units) => {
  const imperial = units === 'imperial';
  const speed = Math.round(kmPerSec * (imperial ? 2236.94 : 3600));
  return speed.toLocaleString('en-US') + (imperial ? ' mph' : ' km/h');
};

// Reuse the same formatters for live updates, the pass list and Sky view.
const formatters = new Map();
const clockFormat = (date, timeFormat, zone, withDate) => {
  const key = [timeFormat, zone, withDate].join('|');
  if (!formatters.has(key)) {
    formatters.set(key, new Intl.DateTimeFormat(undefined, {
      timeZone: zone,
      hourCycle: timeFormat === '12' ? 'h12' : 'h23',
      hour: timeFormat === '12' ? 'numeric' : '2-digit',
      minute: '2-digit',
      ...(withDate ? { weekday: 'short', month: 'short', day: 'numeric' } : { second: '2-digit' })
    }));
  }
  return formatters.get(key).format(date);
};

export const formatTime = (date, timeFormat, zone) => clockFormat(date, timeFormat, zone, false);
export const formatDateTime = (date, timeFormat, zone) => clockFormat(date, timeFormat, zone, true);

export const validZone = zone => {
  if (typeof zone !== 'string' || !zone || zone.length > 64) return false;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

export const displayZone = (settings, place) => {
  if (settings.timeZone === 'UTC') return 'UTC';
  if (settings.timeZone !== 'device' && validZone(place?.zone)) return place.zone;
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
};

export const zoneLabel = (zone, date) => {
  const parts = new Intl.DateTimeFormat(undefined, { timeZone: zone, timeZoneName: 'short' }).formatToParts(date);
  return parts.find(p => p.type === 'timeZoneName')?.value || zone;
};

export const formatDuration = seconds => {
  if (seconds > 0 && seconds < 1) return '<1s';
  const total = Math.max(0, Math.round(seconds));
  // A brief sighting should never read as meeting the 30-second cutoff.
  if (total === 30 && seconds < 30) return '<30s';
  if (total < 60) return total + 's';
  return `${Math.floor(total / 60)}m ${total % 60}s`;
};

// Use the same thresholds in summaries, directions and calendar events.
export const formatElevation = elevation => {
  if (elevation > 0 && elevation < 1) return '<1°';
  if (elevation >= 4.5 && elevation < 5) return '<5°';
  return Math.round(elevation) + '°';
};

export const formatPeak = elevation => formatElevation(elevation) + ' peak';

export const azimuthToCompass = azimuth =>
  compassPoints[((Math.round(azimuth / 22.5) % 16) + 16) % 16];

export const formatAzimuth = degrees =>
  `${azimuthToCompass(degrees)} ${(Math.round(degrees) % 360 + 360) % 360}°`;

export const scorePass = (maxElevation, durationSeconds, sunAltitudeDeg) => {
  const elevationScore = Math.min(maxElevation / 90, 1) * 50;
  const durationScore = Math.min(durationSeconds / 600, 1) * 30;
  const darknessScore = Math.min(Math.max((-sunAltitudeDeg - 6) / 12, 0), 1) * 20;
  return Math.round(elevationScore + durationScore + darknessScore);
};

export const estimateBrightness = (maxElevation, sunAltitudeDeg) => {
  const darkness = Math.min(Math.max((-sunAltitudeDeg - 6) / 12, 0), 1);
  const score = maxElevation * 0.7 + darkness * 30;
  if (score > 70) return 'Very bright';
  if (score > 50) return 'Bright';
  if (score > 30) return 'Moderate';
  return 'Dim';
};
