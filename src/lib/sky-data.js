// Loaded only when Sky view opens. No remote tiles, clock or ephemeris.
import {
  AstroTime, Body, Equator, Horizon, HorizonFromVector, Illumination,
  Observer, RotateVector, Rotation_EQJ_HOR, Spherical, VectorFromSphere
} from 'astronomy-engine';
import catalog from '../assets/stars.json' with { type: 'json' };

// The catalog is referenced to the J2000 equator. Rotate unit vectors to
// the local horizon at the selected instant. No atmospheric refraction.
const stars = catalog.map(([ra, dec, magnitude, name]) => ({
  vector: VectorFromSphere(new Spherical(dec / 1000, ra / 1000, 1), 0),
  magnitude: magnitude / 100,
  name
}));

export const referenceSky = (place, date) => {
  const site = new Observer(place.lat, place.lon, (place.height || 0) * 1000);
  const time = new AstroTime(date);
  const bodyAt = body => {
    const eq = Equator(body, time, site, true, true);
    const { altitude, azimuth } = Horizon(time, site, eq.ra, eq.dec);
    return { name: body, azimuth, elevation: altitude };
  };
  const sun = bodyAt(Body.Sun);
  const moon = bodyAt(Body.Moon);
  moon.phase = Illumination(Body.Moon, time).phase_fraction;
  const objects = [sun, moon];
  if (sun.elevation < -2) {
    objects.push(bodyAt(Body.Venus), bodyAt(Body.Jupiter));
    const rotation = Rotation_EQJ_HOR(time, site);
    for (const { vector, magnitude, name } of stars) {
      const { lat, lon } = HorizonFromVector(RotateVector(rotation, vector));
      if (lat > 0) objects.push({ name, azimuth: lon, elevation: lat, magnitude });
    }
  }
  return { sun, moon, objects: objects.filter(point => point.elevation >= 0) };
};
