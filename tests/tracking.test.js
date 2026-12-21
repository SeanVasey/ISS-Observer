import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readElements, initialElements, refreshElements } from '../src/lib/elements.js';
import { computeGroundTrack, computePosition, getSunSubPoint } from '../src/lib/orbit.js';
import { computePasses } from '../src/lib/passes.js';
import { globeProjection, mapProjection, wrap } from '../src/lib/projection.js';
import { createICS } from '../src/lib/schedule.js';

const tle = [
  'ISS (ZARYA)',
  '1 25544U 98067A   26354.54458139  .00003552  00000+0  70354-4 0  9996',
  '2 25544  51.6320  97.7367 0006902 149.1063 211.0333 15.49931960600645'
];
const time = new Date('2026-12-21T05:55:00Z');
const { satrec } = readElements(tle, 'test', +time);

describe('ISS elements', () => {
  it('boots with a valid bundled orbit without storage or network', () => {
    const { epoch, satrec } = initialElements();
    const position = computePosition(satrec, new Date(epoch));
    assert.ok(position.altitude > 300 && position.altitude < 500);
  });
  it('rejects malformed data, the wrong spacecraft, and bad checksums', () => {
    assert.throws(() => readElements(['bad request']));
    assert.throws(() => readElements(['', tle[1].replace('25544', '24545'), tle[2]]));
    assert.throws(() => readElements(['', tle[1], tle[2].replace('51.6', '52.6')]));
  });
  it('limits old data to replay', () => {
    assert.equal(readElements(tle, 'test', +time).demo, false);
    assert.equal(readElements(tle, 'test', +time + 8 * 86400000).demo, true);
  });
  it('falls back when the primary service sends HTML', async t => {
    t.mock.method(Date, 'now', () => +time);
    const fetch = t.mock.method(globalThis, 'fetch', async url => url.includes('celestrak')
      ? new Response('<html>unavailable</html>')
      : Response.json({ header: tle[0], line1: tle[1], line2: tle[2] }));
    const next = await refreshElements(readElements(tle, 'cached', +time));
    assert.equal(fetch.mock.callCount(), 2);
    assert.equal(next.source, 'Where the ISS at?');
  });
});

describe('Earth views', () => {
  it('centers known places and hides the antipode', () => {
    for (const city of [{ lat: 47.6, lon: -122.3 }, { lat: 51.5, lon: 0 }, { lat: 35.7, lon: 139.7 }]) {
      for (const projection of [mapProjection, globeProjection]) {
        const project = projection(city, 200, 200, 100);
        assert.ok(Math.abs(project(city).x - 200) < 1e-8);
        assert.ok(Math.abs(project(city).y - 100) < 1e-8);
        assert.equal(project(city).visible, true);
      }
      const project = globeProjection(city, 200, 200, 100);
      assert.equal(project({ lat: -city.lat, lon: city.lon + 180 }).visible, false);
    }
  });
  it('wraps across the date line by the short route and keeps north up', () => {
    const project = mapProjection({ lat: 0, lon: 179 }, 360, 180, 90);
    assert.deepEqual(project({ lat: 20, lon: -179 }), { x: 182, y: 70, visible: true });
    assert.equal(wrap(179 - -179), -2);
  });
  it('keeps the station above the limb until it is occluded', () => {
    const project = globeProjection({ lat: 0, lon: 0 }, 100, 0, 0);
    assert.equal(project({ lat: 0, lon: 100 }).visible, false);
    assert.equal(project({ lat: 0, lon: 100 }, 420).visible, true);
    assert.equal(project({ lat: 0, lon: 115 }, 420).visible, false);
  });
  it('samples distinct tracks meeting at the displayed time', () => {
    const past = computeGroundTrack(satrec, new Date(+time - 47 * 60000), 47, 15);
    const future = computeGroundTrack(satrec, time, 47, 15);
    assert.deepEqual(past.at(-1), future[0]);
    assert.ok(past[0].date < time && future.at(-1).date > time);
    assert.notEqual(past[0].lon, future[0].lon);
    assert.ok(past.every(p => Number.isFinite(p.lat + p.lon + p.altitude)));
  });
  it('places the December sun south of the equator near noon UTC', () => {
    const sun = getSunSubPoint(new Date('2026-12-21T12:00:00Z'));
    assert.ok(Math.abs(sun.lon) < 1 && Math.abs(sun.lat + 23.44) < 0.1);
  });
});

describe('Pass forecasts', () => {
  const place = { lat: 47.6062, lon: -122.3321, height: 0 };
  const passes = computePasses(satrec, place, time);
  it('distinguishes orbital peak from the visible part of a pass', () => {
    const pass = passes.find(p => p.visible && p.visibleElevation < p.maxElevation);
    assert.ok(pass.visibleSegments[0].start >= pass.start);
    assert.ok(pass.visibleSegments[0].end <= pass.end);
    assert.equal(Math.max(...pass.elevations), pass.maxElevation);
    assert.ok(passes.every(p => p.end > time && p.duration > 0));
  });
  it('retains the original rise when opened during a pass', () => {
    const midpass = new Date(+passes[0].start + 60000);
    const current = computePasses(satrec, place, midpass)[0];
    assert.deepEqual(current.start, passes[0].start);
  });
  it('does not allow shared place names to insert calendar fields', () => {
    const ics = createICS(passes[0], 'Seattle, WA\r\nATTENDEE:user');
    assert.ok(ics.includes('Seattle\\, WA'));
    assert.ok(!ics.includes('\nATTENDEE:'));
    assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  });
});
