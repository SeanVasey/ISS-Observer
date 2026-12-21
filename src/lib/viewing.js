import { formatAzimuth } from './format.js';

// A pass can reach its geometric peak while the station is still in
// Earth's shadow. Present the actual viewing window first when it exists.
export const viewingGuide = (pass, time) => {
  const window = pass.visibleSegments.find(s => !time || s.end > time);
  if (window) return { ...window, visible: true };
  return {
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
    ? `${formatAzimuth(point.azimuth)} · 0°` : `${formatAzimuth(point.azimuth)} · ${Math.round(point.elevation)}° up`;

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
  const pass = passes.find(p => p.visibleSegments.some(s => s.end > now)) ||
    passes.find(p => p.end > now);
  return pass && { pass, guide: viewingGuide(pass, now) };
};
