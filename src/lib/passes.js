import { gstime, propagate } from 'satellite.js';
import { toDegrees, scorePass, estimateBrightness } from './format.js';
import { computeLookAngles, skyPosition } from './orbit.js';

const SEARCH_STEP = 30000;
const PROFILE_STEP = 5000;
const WINDOW = 72 * 3600000;
// A single ISS pass above a sea-level horizon is shorter than this margin.
const MARGIN = 15 * 60000;

export const visibleAt = (point, minimum = 0) =>
  point.elevation >= minimum && point.sunAltitude < -6 && point.sunlit;

// Find the final millisecond on the inside of a bracket. Time can run
// either way, so the same operation works for rise and set.
const boundary = (inside, outside, test) => {
  while (Math.abs(outside - inside) > 1) {
    const middle = Math.floor((inside + outside) / 2);
    if (test(middle)) inside = middle;
    else outside = middle;
  }
  return inside;
};

const culmination = (left, right, elevation) => {
  while (right - left > 20) {
    const step = Math.floor((right - left) / 3);
    if (elevation(left + step) > elevation(right - step)) right -= step;
    else left += step;
  }
  return Math.round((left + right) / 2);
};

// Eclipse, twilight and a blocked horizon may occur in the same sampling
// interval. Solve each crossing separately before intersecting the windows.
const viewingWindows = (samples, pointAt, peak, minimum) => {
  const start = +samples[0].time, end = +samples.at(-1).time;
  const events = [start, end];
  const tests = [s => s.sunlit, s => s.sunAltitude < -6];
  if (minimum > 0) tests.push(s => s.elevation >= minimum);
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    for (const test of tests) {
      if (test(a) === test(b)) continue;
      const [inside, outside] = test(a) ? [a, b] : [b, a];
      events.push(boundary(+inside.time, +outside.time, ms => test(pointAt(ms))));
    }
  }
  events.sort((a, b) => a - b);
  const windows = [];
  for (let i = 1; i < events.length; i++) {
    const a = events[i - 1], b = events[i];
    if (a === b || !visibleAt(pointAt(Math.round((a + b) / 2)), minimum)) continue;
    const from = pointAt(a), to = pointAt(b);
    const best = peak.time < a ? from : peak.time > b ? to : peak;
    const midway = pointAt(Math.round((a + b) / 2));
    windows.push({ start: from.time, end: to.time, from, best, to, midway });
  }
  return windows;
};

const buildPass = (start, middle, end, pointAt, minimum) => {
  const times = new Set([start, middle, end]);
  for (let t = start + PROFILE_STEP; t < end; t += PROFILE_STEP) times.add(t);
  const samples = [...times].sort((a, b) => a - b).map(pointAt);
  if (samples.some(s => !s)) return null;

  const peak = samples.find(s => +s.time === middle);
  const visibleSegments = viewingWindows(samples, pointAt, peak, minimum);
  const best = visibleSegments.reduce((top, segment) =>
    !top || segment.best.elevation > top.elevation ? segment.best : top, null);
  const visibleDuration = visibleSegments.reduce((seconds, segment) =>
    seconds + (segment.end - segment.start) / 1000, 0);
  const rise = samples[0], set = samples.at(-1);
  return {
    start: rise.time, end: set.time,
    startAz: rise.azimuth, endAz: set.azimuth,
    peakTime: peak.time, peakAz: peak.azimuth, maxElevation: peak.elevation,
    duration: (end - start) / 1000,
    samples, elevations: samples.map(s => s.elevation),
    visibleSegments, visible: Boolean(best), visibleDuration,
    bestTime: best?.time, visibleElevation: best?.elevation ?? 0,
    score: best ? scorePass(best.elevation, visibleDuration, best.sunAltitude) : 0,
    brightness: best ? estimateBrightness(best.elevation, best.sunAltitude) : null
  };
};

export const computePasses = (satrec, observer, start = new Date(), minimum = 0) => {
  const passes = [];
  const end = +start + WINDOW;
  const elevation = ms => {
    const date = new Date(ms);
    const state = propagate(satrec, date);
    return state ? toDegrees(computeLookAngles(observer, state.position, gstime(date)).elevation) : -90;
  };
  const pointAt = ms => skyPosition(satrec, observer, new Date(ms));

  // Locate maxima even for grazing passes that fit between two coarse
  // samples. Use UTC-aligned brackets so a recalculation keeps the same IDs.
  const first = Math.floor((+start - MARGIN) / SEARCH_STEP) * SEARCH_STEP;
  let previous = elevation(first - SEARCH_STEP), current = elevation(first);
  for (let t = first; t <= end + MARGIN; t += SEARCH_STEP) {
    const next = elevation(t + SEARCH_STEP);
    if (current > -1 && current >= previous && current > next) {
      const middle = culmination(t - SEARCH_STEP, t + SEARCH_STEP, elevation);
      const above = ms => elevation(ms) >= 0;
      if (above(middle)) {
        const rise = boundary(middle, middle - MARGIN, above);
        const set = boundary(middle, middle + MARGIN, above);
        if (set > start && rise < end && set > rise) {
          const pass = buildPass(rise, middle, set, pointAt, minimum);
          if (pass) passes.push(pass);
        }
      }
    }
    previous = current;
    current = next;
  }
  return passes;
};
