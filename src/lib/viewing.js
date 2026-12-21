import { formatAzimuth, formatElevation } from './format.js';

// Planning guidance only. The physical visibility model and the observer's
// elevation limit still determine which windows appear in the schedule.
const low = { label: 'Very low', note: 'The visible arc stays below 5°. Find a clear horizon away from trees and buildings.' };
const brief = { label: 'Brief', note: 'You have less than 30 seconds. Look toward the starting point a little early.' };
const fleeting = { label: 'Very low', note: 'The visible arc stays below 5° and lasts under 30 seconds. It will be hard to spot.' };

export const viewingCaution = ({ best, start, end }) => {
  const short = end - start < 30000;
  if (best.elevation < 5) return short ? fleeting : low;
  return short ? brief : null;
};

// One pass can contain more than one window. Use the same choice for the
// tracker, the expanded card and Sky view. Keep a sighting already under
// way, and fall back to the first difficult window if they all are.
const selectWindow = (passes, now = -Infinity) => {
  let first;
  for (const pass of passes) {
    for (const window of pass.visibleSegments) {
      if (window.end <= now) continue;
      const caution = viewingCaution(window);
      const guide = { ...window, visible: true, caution };
      if (window.start <= now || !caution) return { pass, guide, recommended: Boolean(first) };
      first ??= { pass, guide };
    }
  }
  return first;
};

// A pass can reach its geometric peak while the station is still in
// Earth's shadow. Present the actual viewing window first when it exists.
export const viewingGuide = (pass, time) => {
  return selectWindow([pass], time)?.guide || {
    start: pass.start, end: pass.end, visible: false, elapsed: pass.visibleSegments.length > 0,
    from: pass.samples[0], best: pass.samples.find(s => +s.time === +pass.peakTime), to: pass.samples.at(-1)
  };
};

export const guideSteps = guide => {
  const { from, to, best, midway, visible } = guide;
  // When the station leaves or enters eclipse at the highest visible
  // point, give a useful second bearing instead of repeating the first.
  const atEdge = visible && Math.min(best.time - from.time, to.time - best.time) < 1000;
  return [
    [visible ? 'Appears' : 'Rise', from],
    atEdge ? ['Midway', midway] : [visible ? 'Highest' : 'Peak', best],
    [visible ? 'Fades' : 'Set', to]
  ];
};

export const direction = point => Math.round(point.elevation) >= 90
  ? 'Overhead' : Math.round(point.elevation) === 0
    ? `${formatAzimuth(point.azimuth)} · 0°` : `${formatAzimuth(point.azimuth)} · ${formatElevation(point.elevation)} up`;

export const viewingReason = (pass, minimum) => {
  if (pass.visibleSegments.length) return 'The viewing window has ended. The ISS is still above your horizon.';
  if (pass.maxElevation < minimum) return `Below your ${minimum}° viewing limit.`;
  if (pass.samples.every(s => s.sunAltitude >= -6)) return 'The sky is too bright during this pass.';
  if (pass.samples.every(s => !s.sunlit)) return 'The ISS stays in Earth’s shadow.';
  if (minimum && pass.samples.some(s => s.sunlit && s.sunAltitude < -6)) {
    return `The sunlit part is below your ${minimum}° viewing limit.`;
  }
  return 'The ISS is in shadow while your sky is dark.';
};

export const nextWindow = (passes, now) => {
  const selected = selectWindow(passes, now);
  if (selected) return selected;
  const pass = passes.find(p => p.end > now);
  return pass && { pass, guide: viewingGuide(pass, now) };
};

export const topPicks = (passes, now) => {
  const practical = [], difficult = [];
  for (const pass of passes) {
    const selected = selectWindow([pass], now);
    if (!selected) continue;
    if (selected.guide.caution) difficult.push(pass);
    else practical.push(pass);
  }
  return (practical.length ? practical : difficult).sort((a, b) => b.score - a.score).slice(0, 3);
};
