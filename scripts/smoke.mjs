// Run against a production build so the service worker and local imagery
// are included. Fix time relative to the bundled elements for repeatability.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { initialElements } from '../src/lib/elements.js';
import { checkTypography } from './assert-typography.mjs';

// Version 1.4.2 answers requests for the original icon paths from its cache
// even after it has loaded the new HTML. Test the installed app offline so
// a missing entry in the new precache also fails this check.
async function checkInstalledArtwork(page) {
  const manifest = await page.getAttribute('[rel="manifest"]', 'href');
  assert.match(manifest, /^\/assets\/manifest-[\w-]+\.json$/);
  const canonical = JSON.parse(await readFile(new URL('../dist/manifest.json', import.meta.url), 'utf8'));
  const installed = await page.evaluate(url => fetch(url).then(r => r.json()), manifest);
  assert.deepEqual(installed, canonical);
  assert.equal(installed.id, '/');
  assert.equal(installed.start_url, '/');
  const actual = await page.evaluate(async icons => {
    const images = [...document.querySelectorAll('.brand img, #about img')];
    await Promise.all(images.map(img => img.decode()));
    const paths = [
      ...images.map(img => img.src),
      ...Array.from(document.querySelectorAll('link[rel$="icon"]'), link => link.href),
      ...icons.map(icon => icon.src)
    ];
    return Promise.all(paths.map(async src => {
      const bytes = await fetch(src).then(r => r.arrayBuffer());
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      return { path: new URL(src, location.href).pathname, hash: [...new Uint8Array(hash)] };
    }));
  }, installed.icons);
  const originals = ['iss-icon.svg', 'icon-192.png', 'favicon-96.png', 'favicon-32.png',
    'favicon-16.png', 'iss-icon-ios.svg', 'apple-touch-icon.png'];
  const install = JSON.parse(await readFile(new URL('../public/manifest.json', import.meta.url), 'utf8'));
  originals.push(...install.icons.map(icon => icon.src.slice(1)));
  assert.equal(actual.length, originals.length);
  for (const [i, { path, hash }] of actual.entries()) {
    assert.match(path, /^\/assets\//, 'A prior install may have cached ' + path);
    const source = await readFile(new URL('../public/' + originals[i], import.meta.url));
    assert.deepEqual(hash, [...createHash('sha256').update(source).digest()], path);
  }
}

async function checkPagesEntry(browser) {
  const pages = 'https://example.test/ISS-Observer/';
  const live = 'https://iss-observer.vercel.app/';
  const html = await readFile(new URL('../pages.html', import.meta.url), 'utf8');
  const config = await readFile(new URL('../_config.yml', import.meta.url), 'utf8');
  assert.match(config, /^exclude:\n  - index\.html$/m);
  assert.match(html, /^permalink: \/index\.html$/m);
  const entry = html.replace(/^---\n[\s\S]*?\n---\n/, '');
  const context = await browser.newContext();
  await context.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: route.request().url().startsWith(pages) ? entry : '<p>Destination</p>'
  }));
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  for (const hash of ['', '#sky', '#passes', '#tracker', '#lat=1&lon=2']) {
    const request = page.waitForRequest(req => req.isNavigationRequest() && req.url().startsWith(live));
    await page.goto(pages + '?lat=1&lon=2' + hash, { waitUntil: 'commit' });
    await page.waitForURL(live + (hash.includes('lat=') ? '' : hash));
    assert.equal((await request).headers().referer, undefined);
  }
  await context.close();
}

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const url = 'http://127.0.0.1:' + server.httpServer.address().port;
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--disable-webgl']
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
    reducedMotion: 'reduce'
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const external = new Set();
  await context.route('**/*', route => {
    const request = route.request().url();
    if (request.startsWith(url)) return route.continue();
    external.add(new URL(request).hostname);
    return route.abort();
  });
  await page.clock.setFixedTime(initialElements().epoch + 60000);
  await page.goto(url);
  await page.waitForSelector('#viewport.ready');
  await page.waitForSelector('#station');
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Estimated');
  const assertEarth = async () => {
    await page.waitForFunction(() => {
      const canvas = document.querySelector('#earth');
      if (canvas.width < 300) return false;
      const ctx = canvas.getContext('2d');
      return ctx.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3] === 255;
    });
  };
  await assertEarth();
  await page.click('[data-mode="map"]');
  await assertEarth();
  await page.click('#center-user');
  await page.click('#zoom-in');
  await page.click('#zoom-out');
  await page.click('#reset');
  await page.click('[data-mode="globe"]');
  await page.click('#layers-toggle');
  await page.uncheck('[data-layer="path"]');
  assert.equal(await page.isHidden('#legend'), true);
  await page.check('[data-layer="path"]');
  await page.check('[data-layer="sun"]');
  await page.keyboard.press('Escape');
  await page.locator('#viewport').press('ArrowLeft');
  assert.equal(await page.getAttribute('#center-iss', 'aria-pressed'), 'false');
  await page.click('#center-iss');
  const surface = await page.locator('#viewport').boundingBox();
  const x = surface.x + surface.width / 2;
  const y = surface.y + surface.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 100, y + 20, { steps: 3 });
  await page.mouse.up();
  assert.equal(await page.getAttribute('#center-iss', 'aria-pressed'), 'false');
  await page.mouse.wheel(0, -100);
  await page.click('#reset');
  await page.click('#play');
  const before = await page.textContent('#latitude');
  await page.locator('#seek').fill('900');
  assert.notEqual(await page.textContent('#latitude'), before);
  await page.selectOption('#speed', '60');
  await page.click('#live');
  assert.equal(await page.textContent('#latitude'), before);
  await page.click('[data-open="settings"]');
  await page.selectOption('[data-setting="units"]', 'imperial');
  await page.keyboard.press('Escape');
  assert.match(await page.textContent('#velocity'), /mph/);
  await page.click('#next');
  await page.waitForSelector('details[open] .profile');
  const [file] = await Promise.all([
    page.waitForEvent('download'), page.click('details[open] [data-download]')
  ]);
  assert.match(file.suggestedFilename(), /\.ics$/);
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  assert.match(Buffer.concat(chunks).toString(), /BEGIN:VEVENT[\s\S]+DTSTART:[0-9]+T[0-9]+Z[\s\S]+END:VEVENT/);
  await page.click('details[open] [data-share]');
  assert.equal(await page.textContent('#share-point'), '47.6°, -122.3°');
  await page.selectOption('#share-precision', 'precise');
  assert.equal(await page.textContent('#share-point'), '47.6062°, -122.3321°');
  await page.click('#share-copy');
  const shared = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(shared, /pass=/);
  assert.equal(new URL(shared).searchParams.get('lat'), '47.6062');
  await page.click('[data-filter="best"]');
  assert.ok((await page.locator('details').count()) <= 3);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.click('#location-button');
  await page.fill('#location-search', 'Tokyo');
  await page.locator('#results button').first().click();
  assert.match(await page.textContent('#location-name'), /Tokyo/);
  await page.goto(shared);
  await page.waitForSelector('details.shared[open]');
  // Same-origin requests normally include the full page query. Use an
  // uncached asset so the installed worker can't mask the request header.
  const probe = page.waitForRequest(url + '/config.js?referrer-test');
  await page.evaluate(() => fetch('/config.js?referrer-test').then(response => response.text()));
  assert.equal((await probe).headers().referer, url + '/');
  assert.equal(await page.textContent('#location-name'), 'Seattle, WA');
  await page.click('#location-button');
  await page.fill('#location-lat', '0');
  await page.fill('#location-lon', '0');
  await page.click('#coords-form button');
  assert.equal(new URL(page.url()).search, '');
  await page.click('nav a[href="#tracker"]');
  // The hashchange handler unhides the tracker after the navigation click.
  const title = page.locator('.summary h1');
  await title.waitFor({ state: 'visible' });
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 600, 760, 761, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 812 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const lines = await title.evaluate(el => Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)));
    assert.equal(lines, width <= 760 ? 1 : 2, 'Station title at ' + width + 'px');
    if (width === 320) {
      const legend = await page.locator('#legend').boundingBox();
      const nav = await page.locator('nav').boundingBox();
      assert.ok(legend.y + legend.height <= nav.y, 'Orbit legend clears the mobile navigation');
    }
  }
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#viewport.ready');
  await assertEarth();
  await checkInstalledArtwork(page);
  await checkTypography(page);
  assert.equal(await page.textContent('#location-name'), 'Custom coordinates');
  assert.match(await page.textContent('#velocity'), /mph/);
  await page.click('[data-mode="map"]');
  await assertEarth();
  // The sky module has never been loaded in this context. Opening Sky
  // view for the first time without a network still shows reference stars.
  await page.click('nav a[href="#sky"]');
  await page.waitForSelector('#moon');
  await page.click('nav a[href="#tracker"]');
  await page.clock.setFixedTime(initialElements().epoch + 86400000 * 10);
  await page.reload();
  await page.waitForSelector('#viewport.ready');
  assert.equal(await page.textContent('#status'), 'Replay');
  assert.match(await page.textContent('#utc'), /\d{4} /);
  assert.equal(await page.locator('#schedule details').count(), 0);
  await page.click('#next');
  await page.click('#example-start');
  await page.waitForSelector('#schedule summary');
  assert.equal(await page.textContent('#pass-title'), 'Example passes');
  assert.equal(await page.isVisible('#forecast-toggle'), false);
  await page.locator('#schedule summary').first().click();
  assert.equal(await page.isVisible('details[open] [data-download]'), false);
  assert.equal(await page.isVisible('details[open] [data-share]'), false);
  await page.click('details[open] [data-sky]');
  await page.waitForSelector('#moon');
  assert.match(await page.textContent('#example-banner p'), /Example based on the orbit/);
  for (const id of ['sky-calendar', 'sky-share', 'sky-clouds', 'sky-follow']) {
    assert.equal(await page.isVisible('#' + id), false);
  }
  await page.click('nav a[href="#tracker"]');
  // An observer can restore current predictions offline with a recent
  // record. Use a synthetic epoch solely to exercise the expiry transition.
  await page.click('#status');
  const load = text => page.setInputFiles('#orbit-file', {
    name: 'iss.csv', mimeType: 'text/csv', buffer: Buffer.from(text)
  });
  await load('wrong file');
  await page.waitForFunction(() => document.querySelector('#source').textContent.includes('Could not import'));
  assert.equal(await page.textContent('#status'), 'Replay');
  const sample = await readFile(new URL('../tests/fixtures/iss.csv', import.meta.url), 'utf8');
  const stamp = new Date(initialElements().epoch + 86400000 * 9).toISOString().slice(0, -1);
  await load(sample.replace(/\d{4}-\d\d-\d\dT[\d:.]+/, stamp));
  await page.waitForFunction(() => document.querySelector('#source').textContent.includes('Imported orbit file'));
  assert.equal(await page.textContent('#status'), 'Estimated');
  await page.click('#about-done');
  await page.click('#next');
  await page.waitForSelector('details[open]');
  assert.equal(await page.isVisible('#example-banner'), false);
  assert.equal(await page.textContent('#pass-title'), 'Upcoming passes');
  await page.reload();
  await page.waitForSelector('details');
  assert.match(await page.textContent('#source'), /Imported orbit file/);
  // A fresh install must still draw the vector Earth if textures fail.
  const mobile = await browser.newContext({
    serviceWorkers: 'block', hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }
  });
  const phone = await mobile.newPage();
  phone.on('pageerror', error => errors.push(error.message));
  await phone.route('**/*', route => {
    const request = route.request().url();
    if (!request.startsWith(url) || request.endsWith('.webp')) return route.abort();
    return route.continue();
  });
  await phone.addInitScript(() => { window.Worker = undefined; });
  await phone.goto(url);
  await phone.waitForSelector('#viewport.ready');
  assert.ok(await phone.isDisabled('[data-layer="clouds"]'));
  const cdp = await mobile.newCDPSession(phone);
  const visual = await phone.locator('#viewport').boundingBox();
  const touch = (type, positions) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: positions.map((x, id) => ({ x, y: visual.y + visual.height / 2, id }))
  });
  await touch('touchStart', [130, 200]);
  await touch('touchMove', [90, 240]);
  await touch('touchEnd', []);
  await phone.waitForFunction(() => document.querySelector('#halo').offsetWidth > 400);
  await phone.tap('[data-mode="map"]');
  await touch('touchStart', [125]);
  await touch('touchMove', [223]);
  await touch('touchEnd', []);
  assert.equal(await phone.getAttribute('#center-iss', 'aria-pressed'), 'false');
  await mobile.close();
  assert.deepEqual(errors, []);
  assert.deepEqual([...external].sort(), ['api.wheretheiss.at', 'celestrak.org']);
  await checkPagesEntry(browser);
  console.log('Keyless views, passes, preferences, sharing, mobile, offline reload and Pages entry passed.');
} finally {
  await browser?.close();
  await server.close();
}
