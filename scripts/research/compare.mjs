// Usage: node scripts/research/compare.mjs /path/to/skyfield.json
import { readFileSync } from 'node:fs';
import { getSatrec } from '../../src/lib/orbit.js';
import { computePasses } from '../../src/lib/passes.js';

const scenario = JSON.parse(readFileSync(new URL('case.json', import.meta.url)));
const reference = JSON.parse(readFileSync(process.argv[2] || new URL('skyfield.json', import.meta.url)));
const satrec = getSatrec(scenario.tle);
const t0 = new Date(scenario.start);
const results = { matches: 0, missed: 0, extra: 0, visibilityDisagreements: 0 };
const horizon = [], peak = [], window = [], height = [], timing = [];
for (const [city, [lat, lon]] of Object.entries(scenario.locations)) {
  const before = performance.now();
  const actual = computePasses(satrec, { lat, lon, height: 0 }, t0);
  timing.push(performance.now() - before);
  for (const ref of reference[city]) {
    const match = actual.findIndex(p => Math.abs(p.start - ref.start) < 60000);
    if (match < 0) {
      results.missed++;
      continue;
    }
    const [pass] = actual.splice(match, 1);
    results.matches++;
    horizon.push(Math.abs(pass.start - ref.start), Math.abs(pass.end - ref.end));
    peak.push(Math.abs(pass.peakTime - ref.peak));
    height.push(Math.abs(pass.maxElevation - ref.elevation));
    const bounds = pass.visibleSegments.flatMap(s => [s.start, s.end]);
    if (bounds.length !== ref.visible.length) results.visibilityDisagreements++;
    else bounds.forEach((t, i) => window.push(Math.abs(t - ref.visible[i])));
  }
  results.extra += actual.length;
}

const summarize = values => {
  if (!values.length) return { count: 0 };
  values.sort((a, b) => a - b);
  const at = p => +values[Math.floor((values.length - 1) * p)].toFixed(4);
  return { count: values.length, median: at(0.5), p95: at(0.95), max: at(1) };
};
console.log(JSON.stringify({
  ...results,
  horizonDifferenceMs: summarize(horizon),
  peakDifferenceMs: summarize(peak),
  visibleDifferenceMs: summarize(window),
  peakAngleDifferenceDeg: summarize(height),
  forecastTimeMs: summarize(timing)
}, null, 2));

// These tolerances test numerical agreement for the frozen scenario only.
if (results.missed || results.extra || results.visibilityDisagreements ||
    !results.matches || !window.length || Math.max(...horizon, ...peak, ...window) > 1000 ||
    Math.max(...height) > 0.05) process.exitCode = 1;
