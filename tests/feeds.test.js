import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import scenario from '../scripts/research/case.json' with { type: 'json' };
import { parseGP, readElements, sameOrbit } from '../src/lib/elements.js';
import { computePosition, orbitNumber } from '../src/lib/orbit.js';

const csv = readFileSync(new URL('fixtures/iss.csv', import.meta.url), 'utf8');
const tle = scenario.tle;
const clock = Date.parse(scenario.start);
const gp = parseGP(csv);
const record = readElements(gp, 'test', clock);

describe('GP interchange and orbit count', () => {
  it('propagates equivalent TLE and OMM data to the same place', () => {
    const legacy = readElements(tle, 'test', clock);
    assert.equal(legacy.epoch, record.epoch);
    assert.ok(sameOrbit(legacy, record));
    assert.ok(!sameOrbit(legacy, readElements({ ...gp, MEAN_ANOMALY: 210 }, 'test', clock)));
    for (let i = -24; i <= 72; i++) {
      const date = new Date(clock + i * 3600000);
      const a = computePosition(legacy.satrec, date);
      const b = computePosition(record.satrec, date);
      assert.ok(Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lon - b.lon) < 1e-6);
    }
  });
  it('rejects a different vehicle, incompatible frames and missing or malformed values', () => {
    assert.throws(() => parseGP('Gateway error'));
    assert.throws(() => parseGP(csv + csv));
    assert.throws(() => parseGP('NAME,NAME\nx,y'));
    for (const bad of [
      { NORAD_CAT_ID: 1 }, { OBJECT_ID: '1998-067B' }, { TIME_SYSTEM: 'TT' },
      { EPOCH: 'invalid' }, { INCLINATION: 300 }, { MEAN_MOTION: '' }, { MEAN_ANOMALY: NaN },
      { ECCENTRICITY: 1 }, { REF_FRAME: 'EME2000' }, { EPOCH: '2026-02-30T12:00:00' },
      { RA_OF_ASC_NODE: -1 }, { ARG_OF_PERICENTER: 360 }, { BSTAR: '0x03' }
    ]) assert.throws(() => readElements({ ...gp, ...bad }, 'test', clock));
  });
  it('restores five-digit rollover and advances only at ascending equator crossings', () => {
    assert.equal(record.revolution, 160064);
    assert.equal(readElements({ ...gp, REV_AT_EPOCH: 160064 }, 'test', clock).revolution, 160064);
    const at = delta => {
      const date = new Date(record.epoch + delta);
      const position = computePosition(record.satrec, date);
      return [position.lat, orbitNumber(record, position, date)];
    };
    assert.equal(at(-2000)[1], 160063);
    assert.equal(at(0)[1], 160064);
    assert.equal(at(2800000)[1], 160064);
    assert.ok(at(5570000)[0] < 0 && at(5571000)[0] > 0);
    assert.equal(at(5570000)[1], 160064);
    assert.equal(at(5571000)[1], 160065);
  });
});

// Isolate each tab's in-memory state while keeping its shared storage.
const tab = name => import('../src/lib/elements.js?tab=' + name);
const setup = t => {
  const storage = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, value)
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  let now = clock;
  t.mock.method(Date, 'now', () => now);
  return { advance: delta => { now += delta; }, storage };
};

describe('Refresh policy', () => {
  it('checks imported files locally and never treats an import as a network request', async t => {
    setup(t);
    const feed = await tab('file');
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(csv));
    for (const text of [tle.join('\n'), tle.slice(1).join('\r\n'), csv]) {
      const result = feed.importElements(text, record);
      assert.ok(result.imported && result.persisted);
      assert.ok(sameOrbit(result, record));
      assert.equal(feed.refreshStatus().remaining, 0);
    }
    assert.equal(fetch.mock.callCount(), 0);
    await feed.refreshElements(record, true);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(feed.refreshStatus().remaining, feed.MIN_INTERVAL);
  });
  it('keeps the current elements on a wrong, obsolete or unreadable file', async t => {
    const { storage, advance } = setup(t);
    const feed = await tab('file-invalid');
    feed.importElements(csv, record);
    const saved = storage.get('iss-orbit-v2');
    for (const text of [
      tle.join('\n').replace('25544', '25444'), csv + csv, '', 'bad data', 'x'.repeat(65537),
      csv.replace(gp.EPOCH, '2026-12-19T00:00:00'), csv.replace(gp.EPOCH, '2026-12-24T00:00:00')
    ]) assert.throws(() => feed.importElements(text, record));
    advance(7 * 86400000);
    assert.throws(() => feed.importElements(csv, record));
    assert.equal(storage.get('iss-orbit-v2'), saved);
  });
  it('coalesces a burst and reuses a validated result in a second tab', async t => {
    const { advance } = setup(t);
    const one = await tab('one'), two = await tab('two');
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(csv));
    const results = await Promise.all([one.refreshElements(record), one.refreshElements(record, true)]);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(results[0].format, 'OMM CSV');
    assert.ok((await two.refreshElements(record)).reused);
    advance(one.MIN_INTERVAL - 1);
    await two.refreshElements(record, true);
    assert.equal(fetch.mock.callCount(), 1);
    advance(2);
    await two.refreshElements(record, true);
    assert.equal(fetch.mock.callCount(), 2);
  });
  it('pauses the primary on HTTP errors but still accepts a healthy secondary', async t => {
    const { advance } = setup(t);
    const feed = await tab('failover');
    let primary = 0;
    t.mock.method(globalThis, 'fetch', async url => {
      if (url.includes('celestrak')) {
        primary++;
        return new Response('Unavailable', { status: 503 });
      }
      return Response.json({ header: tle[0], line1: tle[1], line2: tle[2] });
    });
    assert.equal((await feed.refreshElements(record)).format, 'TLE');
    assert.match(feed.refreshStatus().issue, /503/);
    advance(feed.REFRESH_INTERVAL);
    assert.equal((await feed.refreshElements(record)).format, 'TLE');
    assert.equal(primary, 1);
    advance(feed.MIN_INTERVAL);
    await feed.refreshElements(record, true);
    assert.equal(primary, 2);
  });
  it('keeps a newer orbit and rejects older, expired or future responses', async t => {
    const { advance } = setup(t);
    const feed = await tab('old');
    let date;
    t.mock.method(globalThis, 'fetch', async url => url.includes('celestrak')
      ? new Response(csv.replace(gp.EPOCH, date)) : new Response('invalid'));
    for (date of ['2026-12-19T12:00:00', '2014-01-01T00:00:00', '2026-12-26T12:00:00']) {
      assert.equal(await feed.refreshElements(record), null);
      advance(feed.MIN_INTERVAL);
    }
  });
  it('reads an existing validated offline TLE cache', async t => {
    const { storage } = setup(t);
    const feed = await tab('upgrade');
    const old = { tle, source: 'CelesTrak', timestamp: clock - 10000 };
    storage.set('iss-tle-cache-v1', JSON.stringify(old));
    assert.equal(feed.refreshStatus().remaining, feed.MIN_INTERVAL - 10000);
    const active = feed.initialElements();
    if (active.epoch === record.epoch) assert.ok(active.cached && active.fresh);
    else assert.ok(active.epoch > record.epoch);
  });
});
