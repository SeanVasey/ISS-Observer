import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { forecastCell, forecastSeries, cloudAt, fetchForecast } from '../src/lib/clouds.js';

const HOUR = 3600000;
const clock = Date.parse('2026-12-21T06:00:00Z');
const series = {
  properties: {
    meta: { updated_at: new Date(clock - HOUR).toISOString(), units: { cloud_area_fraction: '%' } },
    timeseries: [0, 34.7, 100, -1, 125, null, '95', 75].map((value, index) => ({
      time: new Date(clock + index * HOUR).toISOString(),
      data: { instant: { details: { cloud_area_fraction: value } } }
    }))
  }
};

describe('Optional local cloud forecast', () => {
  it('only sends a rounded location, with no name, time or referring URL', async t => {
    let now = clock;
    t.mock.method(Date, 'now', () => now);
    const cell = forecastCell({ lat: 47.6062, lon: -122.3321, name: 'My house' });
    assert.deepEqual(cell, ['47.6', '-122.3']);
    const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
      assert.equal(url, 'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=47.6&lon=-122.3');
      assert.equal(options.referrerPolicy, 'no-referrer');
      assert.equal(options.credentials, 'omit');
      return Response.json(series);
    });
    assert.equal(fetch.mock.callCount(), 0);
    assert.equal((await fetchForecast(cell)).points[1].cover, 35);
    now += 3 * HOUR - 1;
    await fetchForecast(cell);
    assert.equal(fetch.mock.callCount(), 1);
    now += 2;
    await fetchForecast(cell);
    assert.equal(fetch.mock.callCount(), 2);
  });

  it('shows the nearest real sample without hiding clear skies or extending across gaps', () => {
    const forecast = forecastSeries(series, clock);
    assert.deepEqual(forecast.points.map(p => p.cover), [0, 35, 100, 75]);
    assert.equal(cloudAt(forecast, clock).cover, 0);
    assert.equal(cloudAt(forecast, clock + HOUR * 0.9).cover, 35);
    assert.equal(cloudAt(forecast, clock + HOUR * 10.5), null);
    assert.equal(forecastSeries(series, clock + 24 * HOUR), null);
    assert.equal(forecastSeries({}, clock), null);
    assert.equal(cloudAt(null, clock), null);
  });
});
