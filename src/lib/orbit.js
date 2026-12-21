import * as satellite from 'satellite.js';
import { toDegrees, toRadians } from './format.js';

export const getSatrec = data => Array.isArray(data)
  ? satellite.twoline2satrec(data[1], data[2])
  : satellite.json2satrec(data);

// Catalog revolutions advance at northbound equator crossings. Use the
// propagated vertical motion to place the crossing, and the mean rate
// only to count the complete cycles between it and the element epoch.
const nodePhase = (satrec, position, velocity) => {
  const angle = Math.atan2(position.z * satrec.no / 60, velocity.z);
  // Rounding the element epoch to milliseconds can land just before the node.
  return Math.abs(angle) < 0.000002 ? 0 : (angle / (2 * Math.PI) + 1) % 1;
};

export const orbitNumber = (elements, state, date) => {
  const { satrec, epoch, revolution, phase } = elements;
  const expected = (date - epoch) / 60000 * (satrec.mdot + satrec.argpdot) / (2 * Math.PI);
  return revolution + Math.round(expected + phase - state.phase);
};

export const computePosition = (satrec, date = new Date()) => {
  const { position, velocity } = satellite.propagate(satrec, date) ?? {};
  if (!position || !velocity || ![position.x, position.y, position.z, velocity.x, velocity.y, velocity.z]
    .every(Number.isFinite)) {
    return null;
  }
  const gmst = satellite.gstime(date);
  const positionGd = satellite.eciToGeodetic(position, gmst);
  const lat = toDegrees(positionGd.latitude);
  const lon = toDegrees(positionGd.longitude);
  const altitude = positionGd.height;
  const speed = Math.sqrt(
    velocity.x ** 2 + velocity.y ** 2 + velocity.z ** 2
  );
  return {
    lat,
    lon,
    altitude,
    speed,
    position,
    phase: nodePhase(satrec, position, velocity),
    gmst
  };
};

export const computeGroundTrack = (satrec, startDate, minutes, stepSeconds) => {
  const points = [];
  const totalSteps = Math.floor((minutes * 60) / stepSeconds);
  for (let i = 0; i <= totalSteps; i += 1) {
    const date = new Date(startDate.getTime() + i * stepSeconds * 1000);
    const position = computePosition(satrec, date);
    if (position) {
      points.push({ lat: position.lat, lon: position.lon, altitude: position.altitude, date });
    }
  }
  return points;
};

// Both the lighting layer and the pass search use the same solar ephemeris.
// The Sun vector is in AU, the ISS vector in km (satellite.js conventions).
const sunAt = date => satellite.sunPos(satellite.jday(date)).rsun;
const isLit = (sun, position) => satellite.shadowFraction(sun, position) < 0.5;

export const isSatSunlit = (position, date) => isLit(sunAt(date), position);

export const getSunSubPoint = date => {
  const sun = sunAt(date);
  const lon = toDegrees(Math.atan2(sun.y, sun.x) - satellite.gstime(date));
  return {
    lat: toDegrees(Math.atan2(sun.z, Math.hypot(sun.x, sun.y))),
    lon: ((lon + 540) % 360) - 180
  };
};

export const computeLookAngles = (observer, position, gmst) => {
  const site = {
    longitude: toRadians(observer.lon),
    latitude: toRadians(observer.lat),
    height: observer.height ?? 0
  };
  return satellite.ecfToLookAngles(site, satellite.eciToEcf(position, gmst));
};

// Project the solar direction onto the observer's local vertical. Civil
// twilight uses the geometric altitude of the Sun's center, without refraction.
export const solarAltitude = (observer, sun, gmst) => {
  const longitude = toRadians(observer.lon) + gmst;
  const latitude = toRadians(observer.lat);
  const z = Math.cos(latitude) * (sun.x * Math.cos(longitude) + sun.y * Math.sin(longitude))
    + Math.sin(latitude) * sun.z;
  return toDegrees(Math.asin(Math.max(-1, Math.min(1, z / Math.hypot(sun.x, sun.y, sun.z)))));
};

export const skyPosition = (satrec, observer, time) => {
  const state = satellite.propagate(satrec, time);
  if (!state) return null;
  const gmst = satellite.gstime(time);
  const look = computeLookAngles(observer, state.position, gmst);
  const sun = sunAt(time);
  return {
    time,
    elevation: toDegrees(look.elevation),
    azimuth: (toDegrees(look.azimuth) + 360) % 360,
    range: look.rangeSat,
    sunAltitude: solarAltitude(observer, sun, gmst),
    sunlit: isLit(sun, state.position)
  };
};
