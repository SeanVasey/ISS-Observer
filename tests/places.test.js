import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { globeProjection, mapProjection, surfacePoint, wrap } from '../src/lib/projection.js';
import { coordinatePair, nearest, searchPlaces, unpackPlaces } from '../src/lib/gazetteer.js';
import { buildShareParams, parseShareParams } from '../src/lib/share.js';
import data from '../src/assets/places.json' with { type: 'json' };

describe('Picking locations on Earth', () => {
  for (const globe of [true, false]) {
    it('round-trips visible points through the ' + (globe ? 'globe' : 'map'), () => {
      const frame = { cx: 450, cy: 225, radius: 175, globe };
      for (const lat of [-75, -30, 0, 51, 83]) {
        for (const lon of [-179, -20, 179]) {
          const camera = { lat, lon };
          const project = globe ? globeProjection(camera, 175, 450, 225) : mapProjection(camera, 350, 450, 225);
          for (const point of [{ lat, lon }, { lat: lat / 2, lon: wrap(lon + 25) }, { lat: 0, lon: wrap(lon - 17) }]) {
            const projected = project(point);
            if (!projected.visible) continue;
            const hit = surfacePoint(camera, frame, projected);
            assert.ok(Math.abs(hit.lat - point.lat) < 1e-8);
            assert.ok(Math.abs(wrap(hit.lon - point.lon)) < 1e-8);
          }
        }
      }
    });
  }
  it('rejects taps on space, and finds nearby locations across the date line', () => {
    const camera = { lat: 0, lon: 179.97 };
    const frame = { cx: 100, cy: 100, radius: 90, globe: true };
    assert.equal(surfacePoint(camera, frame, { x: 4, y: 4 }), null);
    assert.equal(nearest(camera, [{ lat: 0, lon: -179.97 }]).lon, -179.97);
  });
});

describe('Offline city search', () => {
  const places = unpackPlaces(data);
  it('matches diacritics and disambiguates names and zones', () => {
    assert.equal(searchPlaces('sao paulo', places)[0].zone, 'America/Sao_Paulo');
    assert.equal(searchPlaces('London UK', places)[0].zone, 'Europe/London');
    assert.equal(searchPlaces('Paris', places)[0].zone, 'Europe/Paris');
    assert.equal(searchPlaces('Paris, TX', places)[0].zone, 'America/Chicago');
  });
  it('validates pasted coordinates, names and shared time zones', () => {
    assert.deepEqual(coordinatePair(' 35.7, 139.69 '), { lat: 35.7, lon: 139.69 });
    assert.equal(coordinatePair('91,0'), null);
    assert.equal(coordinatePair('40, angle'), null);
    const spot = searchPlaces('Tokyo', places)[0];
    const link = buildShareParams(spot, { start: new Date() }, spot.name);
    assert.equal(parseShareParams(link).observer.zone, 'Asia/Tokyo');
    link.set('zone', 'unrecognized');
    assert.ok(!parseShareParams(link).observer.zone);
    link.set('lat', '27abc');
    assert.equal(parseShareParams(link).observer, null);
  });
});
