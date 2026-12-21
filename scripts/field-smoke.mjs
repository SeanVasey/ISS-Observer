// Exercise a complete sighting plan using real calculations and deterministic
// provider responses. No live API calls, including in the offline test.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';
import { preview } from 'vite';
import scenario from './research/case.json' with { type: 'json' };

const csv = await readFile(new URL('../tests/fixtures/iss.csv', import.meta.url), 'utf8');
const start = Date.parse(scenario.start);
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const root = 'http://127.0.0.1:' + server.httpServer.address().port;
const engine = { chromium, firefox, webkit }[process.env.TEST_BROWSER || 'chromium'];
const errors = [];
const requests = [];
const conditions = {
  properties: {
    meta: { updated_at: scenario.start, units: { cloud_area_fraction: '%' } },
    timeseries: Array.from({ length: 76 }, (_, i) => ({
      time: new Date(start + i * 3600000).toISOString(),
      data: { instant: { details: { cloud_area_fraction: 31.2 } } }
    }))
  }
};

const intercept = async route => {
  const url = new URL(route.request().url());
  if (url.origin === root) return route.continue();
  requests.push(url);
  if (url.hostname === 'celestrak.org' && url.search === '?CATNR=25544&FORMAT=CSV') {
    return route.fulfill({ contentType: 'text/csv', body: csv });
  }
  if (url.hostname === 'api.met.no') {
    return route.fulfill({ json: conditions });
  }
  return route.abort();
};
const fits = async page => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'Page wider than viewport at ' + page.url() + ' ' + JSON.stringify(page.viewportSize()));
};
const visibleDisk = async page => {
  await page.waitForSelector('#sky-marker');
  await page.waitForSelector('#moon');
  const result = await page.locator('#sky-dome').evaluate(el => {
    const ctx = el.getContext('2d');
    const pixels = ctx.getImageData(0, 0, el.width, el.height).data;
    let orange = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 230 && pixels[i + 1] < 180 && pixels[i + 2] < 120) orange++;
    }
    return { orange, center: ctx.getImageData(el.width / 2, el.height / 2, 1, 1).data[3] };
  });
  assert.ok(result.orange > 100 && result.center === 255, 'Expected a highlighted sky path on an opaque disk');
};

const deviceLocation = async page => {
  await page.setViewportSize({ width: 375, height: 568 });
  await page.click('nav a[href="#tracker"]');
  await page.waitForSelector('#viewport.ready');
  await page.evaluate(() => {
    window.geoCalls = [];
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
      getCurrentPosition: (success, failure) => window.geoCalls.push({ success, failure })
    } });
  });
  await page.click('#location-button');
  assert.equal(await page.evaluate(() => window.geoCalls.length), 0);
  for (const [code, expected] of [[1, /Allow location/], [2, /Location Services/], [3, /timed out/]]) {
    await page.click('#use-location');
    assert.match(await page.textContent('#location-feedback'), /Finding/);
    await page.evaluate(code => window.geoCalls.at(-1).failure({ code }), code);
    assert.match(await page.textContent('#location-feedback'), expected);
    assert.ok(await page.locator('#location-feedback').evaluate(el =>
      el.getBoundingClientRect().bottom < el.closest('dialog').getBoundingClientRect().bottom));
  }
  await page.click('#use-location');
  await page.click('#use-location'); // Cancel before an old response arrives.
  await page.evaluate(() => window.geoCalls.at(-1).success({ coords: { latitude: 0, longitude: 0 } }));
  assert.equal(await page.textContent('#location-name'), 'Seattle, WA');
  assert.equal(await page.isVisible('#location'), true);
  await page.click('#use-location');
  await page.fill('#location-lat', '12');
  await page.evaluate(() => window.geoCalls.at(-1).success({ coords: { latitude: 0, longitude: 0 } }));
  assert.equal(await page.inputValue('#location-lat'), '12');
  assert.equal(await page.textContent('#location-name'), 'Seattle, WA');
  await page.click('#use-location');
  await page.evaluate(() => window.geoCalls.at(-1).success({ coords: { latitude: -33.8688, longitude: 151.2093 } }));
  await page.waitForSelector('#location', { state: 'hidden' });
  await page.waitForSelector('#observer');
  assert.equal(await page.getAttribute('#center-iss', 'aria-pressed'), 'false');
  assert.match(await page.textContent('#location-name'), /Sydney/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('vasey-location')).lat), -33.8688);
  await page.click('#center-iss');
  await page.waitForSelector('#station');
};

const watchPass = async browser => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 }, reducedMotion: 'reduce', locale: 'en-US',
    timezoneId: 'Asia/Tokyo', serviceWorkers: 'block'
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === root) return route.continue();
    if (url.hostname === 'celestrak.org') return route.fulfill({ contentType: 'text/csv', body: csv });
    errors.push(url.hostname);
    return route.abort();
  });
  // Supply a device that grants, denies and then grants a new request.
  await page.addInitScript(() => {
    let calls = 0;
    window.wakeEvents = [];
    Object.defineProperty(navigator, 'wakeLock', { value: { async request(type) {
      window.wakeEvents.push(type);
      if (++calls === 2) throw new Error('Power saving');
      return Object.assign(new EventTarget(), {
        released: false,
        async release() {
          this.released = true;
          window.wakeEvents.push('release');
          this.dispatchEvent(new Event('release'));
        }
      });
    } } });
  });
  const at = async stamp => {
    await page.clock.setFixedTime(Date.parse('2026-12-21T' + stamp + 'Z'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  };
  await at('13:55:00');
  await page.goto(root + '/#sky');
  await visibleDisk(page);
  await page.locator('#watch-open').press('Enter');
  assert.equal(await page.textContent('#watch-state'), 'Appears in');
  assert.match(await page.textContent('#watch-direction'), /NNW 328° · 35° up/);
  assert.match(await page.textContent('#watch-date'), /PST/);
  assert.deepEqual(await page.evaluate(() => window.wakeEvents), []);
  await page.click('#watch-awake');
  await page.waitForSelector('#watch-awake[aria-pressed="true"]');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.wakeEvents.includes('release'));
  assert.equal(await page.evaluate(() => document.activeElement.id), 'watch-open');
  await page.click('#watch-open');
  await page.click('#watch-red');
  assert.equal(await page.isVisible('#watch.red'), true);
  await page.click('#watch-awake');
  await page.waitForFunction(() => document.querySelector('#watch-hint').textContent.includes('unavailable'));
  await page.click('#watch-awake');
  await at('14:11:55'); // Cross the 15-minute calculation boundary while watching.
  await page.waitForFunction(() => document.querySelector('#watch-clock').textContent === '00:00:04');
  await at('14:12:38');
  await page.waitForSelector('#watch[data-phase="live"]');
  assert.equal(await page.textContent('#watch-clock'), '00:05:22');
  assert.match(await page.textContent('#watch-direction'), /39° up/);
  for (const [width, height] of [[320, 568], [812, 375], [390, 844]]) {
    await page.setViewportSize({ width, height });
    assert.ok(await page.locator('#watch').evaluate(d => d.scrollWidth <= innerWidth && d.scrollHeight <= innerHeight));
  }
  await at('14:18:02');
  await page.waitForSelector('#watch[data-phase="ended"]');
  assert.equal(await page.isVisible('#watch-awake'), false);
  assert.equal(await page.textContent('#watch-clock'), '00:00:00');
  assert.deepEqual(await page.evaluate(() => window.wakeEvents), ['screen', 'release', 'screen', 'screen', 'release']);
  await page.click('#watch .close');
  // The next window lasts less than a second. Keep it selectable without
  // presenting it as the best next opportunity to see the station.
  await page.click('nav a[href="#tracker"]');
  await page.waitForFunction(() => document.getElementById('next-label').textContent === 'Recommended pass');
  assert.match(await page.textContent('#next-pass'), /05:25 PST · 26° peak/);
  await page.click('#next');
  await page.waitForSelector('#schedule details[open]');
  assert.match(await page.textContent('#schedule details[open] summary'), /26° peak/);
  await page.click('[data-filter="visible"]');
  const low = page.locator('#schedule details').first();
  assert.match(await low.textContent(), /Very low/);
  assert.equal(await low.locator('[data-duration]').textContent(), '<1s');
  await low.locator('summary').click();
  await low.locator('[data-sky]').click();
  await page.waitForSelector('#sky-condition.caution');
  assert.match(await page.textContent('#sky-duration'), /<1° peak/);
  await page.click('#watch-open');
  assert.equal(await page.textContent('#watch-state'), 'Very low · Appears in');
  await page.click('#watch .close');
  await deviceLocation(page);
  await context.close();
};

let browser;
try {
  browser = await engine.launch(engine === chromium ? {
    executablePath: process.env.CHROMIUM_PATH, args: ['--disable-webgl']
  } : {});
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce', locale: 'en-US', timezoneId: 'Asia/Tokyo',
    serviceWorkers: engine === chromium ? 'allow' : 'block'
  });
  await context.route('**/*', intercept);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(start);
  // Inspect Web Share without displaying the operating system's share sheet.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true, value: async ({ url }) => { window.sharedURL = url; }
    });
  });
  await page.goto(root);
  await page.waitForSelector('#viewport.ready');
  await page.waitForFunction(() => document.querySelector('#source').textContent.includes('OMM CSV'));
  assert.equal(requests.length, 1);
  await page.click('#subpoint');
  assert.match(await page.textContent('#period'), /^92m/);
  assert.ok(await page.textContent('#position-region'));
  await page.keyboard.press('Escape');
  await page.click('#station');
  await page.waitForSelector('#position-info[open]');
  await page.keyboard.press('Escape');
  const station = await page.locator('#station').boundingBox();
  const x = station.x + station.width / 2, y = station.y + station.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 45, y + 12, { steps: 8 });
  await page.mouse.up();
  assert.equal(await page.isVisible('#position-info'), false, 'Dragging a pin must not open the dialog');
  assert.equal(await page.getAttribute('#center-iss', 'aria-pressed'), 'false');
  await page.click('#center-user');
  await page.locator('#observer').press('Enter');
  await page.waitForSelector('#location[open]');
  await page.keyboard.press('Escape');
  await page.click('#reset');
  await page.click('#layers-toggle');
  await page.check('[data-layer="footprint"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#legend [data-key="footprint"]');
  await page.click('#next');
  await page.waitForSelector('details[open]');
  assert.match(await page.textContent('#pass-zone'), /America\/Los Angeles/);
  assert.equal(await page.locator('details').count(), 19);
  assert.match(await page.textContent('details[open] .pass-path'), /04:39:03/);
  assert.match(await page.textContent('details[open] summary'), /9° peak/);
  await page.click('[data-filter="visible"]');
  assert.equal(await page.locator('details').count(), 7);
  await page.selectOption('#passes [data-setting="minimum"]', '20');
  await page.waitForFunction(() => document.querySelectorAll('#schedule details').length === 4);
  assert.equal(await page.locator('details').count(), 4);
  await page.locator('summary').first().click();
  await page.click('details[open] [data-sky]');
  await visibleDisk(page);
  assert.equal(await page.locator('#sky-cues button').count(), 3);
  assert.match(await page.textContent('#sky-duration'), /39° peak/);
  await page.locator('#sky-cues button').first().click();
  const initial = await page.inputValue('#sky-progress');
  const marker = await page.locator('#sky-marker').boundingBox();
  await page.locator('#sky-cues button').last().click();
  assert.notEqual(await page.inputValue('#sky-progress'), initial);
  await page.mouse.click(marker.x + marker.width / 2, marker.y + marker.height / 2);
  assert.ok(Math.abs(await page.inputValue('#sky-progress') - initial) < 3, 'Tap on path seeks back to first cue');
  await page.click('#sky-play');
  await page.waitForFunction(v => Number(document.querySelector('#sky-progress').value) > Number(v), initial);
  await page.click('#sky-play');
  assert.equal(await page.getAttribute('#sky-play', 'aria-label'), 'Play pass at 30×');
  await page.locator('#sky-progress').fill('0');
  await page.locator('#sky-progress').press('ArrowRight');
  assert.equal(await page.inputValue('#sky-progress'), '1');
  await page.click('#sky-labels');
  assert.equal(await page.getAttribute('#sky-labels', 'aria-pressed'), 'false');
  await page.click('#sky-next');
  await page.click('#sky-prev');
  const selection = await page.inputValue('#sky-select');
  await page.click('#sky-share');
  assert.equal(await page.textContent('#share-point'), '47.6°, -122.3°');
  await page.uncheck('#share-name');
  await page.click('#share-native');
  const anonymous = new URL(await page.evaluate(() => window.sharedURL));
  assert.equal(anonymous.searchParams.has('loc'), false);
  assert.equal(anonymous.searchParams.get('lon'), '-122.3');
  await page.click('#sky-share');
  await page.selectOption('#share-precision', 'precise');
  await page.click('#share-native');
  const shared = new URL(await page.evaluate(() => window.sharedURL));
  assert.equal(shared.hash, '#sky');
  assert.equal(shared.searchParams.get('zone'), 'America/Los_Angeles');
  assert.equal(shared.searchParams.get('min'), '20');
  for (const width of [320, 375, 768, 1024, 1920]) {
    await page.setViewportSize({ width, height: 812 });
    await fits(page);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.click('#sky-clouds');
  assert.equal(requests.length, 1);
  assert.equal(await page.textContent('#forecast-location'), '47.6°, -122.3°');
  await page.click('#forecast-load');
  await page.waitForSelector('#forecast', { state: 'hidden' });
  assert.equal(requests.at(-1).search, '?lat=47.6&lon=-122.3');
  assert.match(await page.textContent('#sky-clouds'), /31%/);
  await page.click('nav a[href="#passes"]');
  // Returning from Sky view renders the deferred list on hashchange.
  await page.waitForSelector('#passes .cloud-percent');
  assert.equal(await page.locator('.cloud-percent').count(), 4);
  await page.click('#forecast-toggle');
  await page.click('#forecast-load');
  await page.waitForSelector('.cloud-percent', { state: 'detached' });
  await page.click('#forecast-toggle');
  const saved = await page.evaluate(() => localStorage.getItem('observer-clouds'));
  await page.evaluate(() => localStorage.removeItem('observer-clouds'));
  await page.click('#forecast-load');
  assert.equal(await page.isVisible('#forecast-privacy'), true, 'Explain location sharing again on cache miss');
  assert.equal(requests.length, 2);
  await page.evaluate(data => localStorage.setItem('observer-clouds', data), saved);
  await page.keyboard.press('Escape');
  await page.click('#forecast-toggle');
  await page.click('#forecast-load');
  await page.waitForSelector('.cloud-percent');
  assert.equal(requests.length, 2);
  await page.click('[data-open="settings"]');
  assert.equal(await page.inputValue('#settings [data-setting="minimum"]'), '20');
  await page.selectOption('[data-setting="timeZone"]', 'device');
  await page.selectOption('[data-setting="reminder"]', '5');
  await page.keyboard.press('Escape');
  assert.match(await page.textContent('#pass-zone'), /Device time · Asia\/Tokyo/);

  await page.click('#location-button');
  await page.click('#save-place');
  await page.fill('#location-search', 'Paris, TX');
  await page.waitForSelector('#results button');
  await page.locator('#location-search').press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.match(await page.textContent('#location-name'), /Paris, TX/);
  assert.equal(await page.locator('.cloud-percent').count(), 0);
  await page.click('#location-button');
  await page.locator('#saved-list button').first().click();
  assert.equal(await page.textContent('#location-name'), 'Seattle, WA');
  await page.click('#location-button');
  await page.click('#pick-location');
  await page.waitForSelector('#pick-center');
  await page.locator('#viewport').press('ArrowRight');
  await page.locator('#viewport').press('Enter');
  await page.fill('#location-title-input', 'Lookout');
  await page.click('#coords-form button');
  assert.equal(await page.textContent('#location-name'), 'Lookout');
  await page.click('[data-open="settings"]');
  await page.selectOption('#settings [data-setting="minimum"]', '10');
  await page.keyboard.press('Escape');
  await page.goto(shared.toString());
  await visibleDisk(page);
  assert.equal(await page.inputValue('#sky-select'), selection);
  assert.equal(await page.textContent('#location-name'), 'Seattle, WA');
  assert.equal(await page.isChecked('[data-layer="footprint"]'), true);
  await page.click('[data-open="settings"]');
  assert.equal(await page.inputValue('#settings [data-setting="minimum"]'), '20');
  await page.selectOption('#settings [data-setting="units"]', 'imperial');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('vasey-settings')).minimum), 10);

  if (engine === chromium) {
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await context.setOffline(true);
    await page.reload();
    await visibleDisk(page);
    assert.equal(await page.inputValue('#sky-select'), selection);
    await page.click('#location-button');
    await page.fill('#location-search', 'Paris, TX');
    await page.waitForSelector('#results button');
    await page.keyboard.press('Escape');
    await page.clock.setFixedTime(Date.parse('2026-12-21T14:12:20Z'));
    await page.reload();
    await page.waitForSelector('#sky-follow[aria-pressed="true"]');
    await page.click('#sky-play');
    await page.click('#sky-follow');
    assert.match(await page.textContent('#sky-time'), /Live/);
    await page.click('nav a[href="#tracker"]');
    await page.waitForSelector('#viewport.ready');
  }
  await watchPass(browser);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests.map(url => url.hostname), ['celestrak.org', 'api.met.no']);
  console.log(engine.name() + ' passed sighting, sky, watch, cloud privacy, time zone, saved observer and map picker checks.');
} finally {
  await browser?.close();
  await server.close();
}
