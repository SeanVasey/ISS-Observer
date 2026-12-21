import * as satellite from 'satellite.js';
import sunCalc from 'suncalc';
import { toDegrees, scorePass, estimateBrightness } from './format.js';
import { computeLookAngles, isSatSunlit } from './orbit.js';

const STEP_MS = 20000;
const PASS_WINDOW_HOURS = 72;
const isObserverDark = (date, observer) => {
  const sunPosition = sunCalc.getPosition(date, observer.lat, observer.lon);
  const sunAltitude = toDegrees(sunPosition.altitude);
  return { dark: sunAltitude < -6, altitude: sunAltitude };
};

const buildPass = (pass, observer) => {
  const duration = (pass.end - pass.start) / 1000;
  const visibleDuration = pass.visibleSegments.reduce((seconds, segment) =>
    seconds + ((segment.end || pass.end) - segment.start) / 1000, 0);
  const darkAtPeak = isObserverDark(pass.bestTime || pass.peakTime, observer).altitude;
  const score = scorePass(pass.visibleElevation, visibleDuration, darkAtPeak);
  const brightness = estimateBrightness(pass.visibleElevation, darkAtPeak);
  return {
    ...pass,
    duration,
    score,
    brightness
  };
};

export const computePasses = (satrec, observer, start = new Date()) => {
  const passes = [];
  const endTime = new Date(start.getTime() + PASS_WINDOW_HOURS * 3600 * 1000);
  let currentPass = null;
  let maxElevation = -90;
  let peakData = null;

  for (
    // Include the rise of a pass already in progress.
    let time = new Date(Math.floor(start.getTime() / STEP_MS) * STEP_MS - 15 * 60000);
    time <= endTime;
    time = new Date(time.getTime() + STEP_MS)
  ) {
    const { position } = satellite.propagate(satrec, time);
    if (!position) {
      continue;
    }
    const gmst = satellite.gstime(time);
    const lookAngles = computeLookAngles(observer, position, gmst);
    const elevationDeg = toDegrees(lookAngles.elevation);
    const azimuthDeg = (toDegrees(lookAngles.azimuth) + 360) % 360;

    if (elevationDeg > 0 && !currentPass) {
      currentPass = {
        start: new Date(time),
        startAz: azimuthDeg,
        maxElevation: elevationDeg,
        peakTime: new Date(time),
        peakAz: azimuthDeg,
        end: null,
        endAz: null,
        visible: false,
        visibleElevation: 0,
        elevations: [],
        visibleSegments: []
      };
      maxElevation = elevationDeg;
      peakData = { time: new Date(time), az: azimuthDeg };
    }

    if (currentPass) {
      if (elevationDeg > maxElevation) {
        maxElevation = elevationDeg;
        peakData = { time: new Date(time), az: azimuthDeg };
      }

      currentPass.elevations.push(Math.max(0, elevationDeg));
      const sunlit = isSatSunlit(position, time);
      const { dark } = isObserverDark(time, observer);
      if (elevationDeg > 0 && sunlit && dark) {
        currentPass.visible = true;
        if (elevationDeg > currentPass.visibleElevation) {
          currentPass.bestTime = new Date(time);
          currentPass.visibleElevation = elevationDeg;
        }
        const lastSegment = currentPass.visibleSegments.at(-1);
        if (!lastSegment || lastSegment.end) {
          currentPass.visibleSegments.push({ start: new Date(time), end: null });
        }
      } else if (currentPass.visibleSegments.length) {
        const lastSegment = currentPass.visibleSegments.at(-1);
        if (lastSegment && !lastSegment.end) {
          lastSegment.end = new Date(time);
        }
      }

      if (elevationDeg <= 0) {
        currentPass.end = new Date(time);
        currentPass.endAz = azimuthDeg;
        currentPass.maxElevation = maxElevation;
        currentPass.peakTime = peakData.time;
        currentPass.peakAz = peakData.az;
        if (currentPass.end > start) passes.push(buildPass(currentPass, observer));
        currentPass = null;
        maxElevation = -90;
        peakData = null;
      }
    }
  }

  if (currentPass) {
    currentPass.end = new Date(endTime);
    currentPass.endAz = currentPass.endAz ?? currentPass.startAz;
    currentPass.maxElevation = maxElevation;
    currentPass.peakTime = peakData?.time ?? currentPass.start;
    currentPass.peakAz = peakData?.az ?? currentPass.startAz;
    if (currentPass.end > start) passes.push(buildPass(currentPass, observer));
  }

  return passes;
};
