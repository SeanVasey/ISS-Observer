import assert from 'node:assert/strict';
import { drawCities } from '../src/lib/map-labels.js';
import { describe, it } from 'node:test';
import { geometry, limitLatitude, needsReframe, projection, zoomCamera } from '../src/lib/camera.js';
import { footprint, surfacePoint, wrap } from '../src/lib/projection.js';
import { groundRegion } from '../src/lib/regions.js';

describe('Earth controls', () => {
  it('moves or hides city text that would cover the path', () => {
    const drawn = [];
    const ctx = {
      save() {}, restore() {}, fillRect() {}, strokeText() {},
      fillText: (name, x) => drawn.push([name, x])
    };
    const right = { left: 98, right: 168, top: 70, bottom: 90, tx: 106 };
    const left = { left: 32, right: 102, top: 70, bottom: 90, tx: 33 };
    const layout = { cities: [{ name: 'Jakarta', x: 100, y: 80, placements: [right, left] }] };
    const path = [{ left: 130, right: 146, top: 79, bottom: 94 }];
    drawCities(ctx, layout, [], []);
    drawCities(ctx, layout, [], path);
    drawCities(ctx, layout, [left], path);
    assert.deepEqual(drawn, [['Jakarta', 106], ['Jakarta', 33]]);
  });
  for (const globe of [false, true]) {
    const mode = globe ? 'globe' : 'map';
    it('keeps a point under a zoom or pinch on the ' + mode, () => {
      const frame = geometry(globe, 550, 380, 3);
      for (const lat of [-70, -33, 0, 50, 69]) {
        for (const lon of [-178, 17, 179]) {
          const camera = { lat: limitLatitude(lat, frame), lon };
          const from = { x: 369, y: 205 };
          const location = surfacePoint(camera, frame, from);
          for (const to of [from, { x: 329, y: 180 }]) {
            const next = zoomCamera(camera, frame, 3.7, from, to);
            const pinned = projection(geometry(globe, 550, 380, 3.7), next)(location);
            assert.ok(Math.hypot(to.x - pinned.x, to.y - pinned.y) < 1e-6);
            assert.ok(Math.abs(wrap(next.lon - camera.lon)) < 60);
          }
        }
      }
    });
    it('recenters on the ' + mode + ' when a narrow or highly zoomed view loses the station', () => {
      const station = { lon: -179, lat: 51, altitude: 420 };
      for (const [width, height] of [[320, 254], [1500, 280], [360, 680]]) {
        const frame = geometry(globe, width, height, 4);
        assert.ok(needsReframe({ lon: -110, lat: 51 }, frame, station));
        assert.ok(!needsReframe({ lon: 179, lat: 51 }, frame, station));
      }
    });
  }

  it('keeps the same camera when zooming on empty space', () => {
    const camera = { lon: 17, lat: 42 };
    assert.deepEqual(zoomCamera(camera, geometry(true, 800, 500, 1), 1.2, { x: 5, y: 5 }), camera);
  });

  it('respects limits for maps that include both poles', () => {
    const frame = geometry(false, 330, 255, 1);
    assert.equal(Math.abs(limitLatitude(-52, frame)), 0);
    assert.ok(!needsReframe({ lon: 168, lat: 0 }, frame, { lon: 172, lat: -52 }));
    assert.ok(needsReframe({ lon: 168, lat: 0 }, frame, { lon: -110, lat: 15 }));
  });
});

describe('Line of sight and surface names', () => {
  it('closes the horizon and shrinks it for a higher elevation limit', () => {
    const station = { lat: 0, lon: 179.9, altitude: 420 };
    const horizon = footprint(station);
    const elevated = footprint(station, 30);
    assert.ok(horizon[0].lat > 20 && horizon[0].lat < 21);
    assert.ok(elevated[0].lat > 5 && elevated[0].lat < 6);
    assert.ok(horizon[45].lon < -150);
    assert.ok(horizon.every(p => Math.abs(p.lon) <= 180));
    assert.ok(Math.abs(horizon[0].lon - horizon.at(-1).lon) < 1e-8);
    assert.equal(horizon[0].lat, horizon.at(-1).lat);
  });

  it('distinguishes islands, inland areas, enclaves and open water on both sides of the date line', () => {
    for (const [lat, lon, name] of [
      [1.3521, 103.8198, 'Singapore'], [35.88, 14.46, 'Malta'],
      [-29.50, 28, 'Lesotho'], [52.52, 13.405, 'Germany'],
      [12.1, 65, 'Arabian Sea'], [-15.15, -98.02, 'South Pacific Ocean'],
      [30, -179.99, 'North Pacific Ocean'], [30, 179.99, 'North Pacific Ocean']
    ]) assert.equal(groundRegion({ lat, lon }), name);
  });
});
