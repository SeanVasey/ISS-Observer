// The downloadable file must work in isolation, even after its ISS record
// expires. No localhost server or service worker may supply an asset.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';
import { initialElements } from '../src/lib/elements.js';
import { checkTypography } from './assert-typography.mjs';

const file = new URL('../artifacts/ISS-Observer.html', import.meta.url);
const engine = { chromium, firefox, webkit }[process.env.TEST_BROWSER || 'chromium'];
const browser = await engine.launch(engine === chromium ? {
  executablePath: process.env.CHROMIUM_PATH, args: ['--disable-webgl']
} : {});
try {
  for (const expired of [false, true]) {
    const context = await browser.newContext({
      viewport: { width: expired ? 375 : 1280, height: 850 },
      offline: true, serviceWorkers: 'block', reducedMotion: 'reduce'
    });
    const page = await context.newPage();
    const requests = [], errors = [];
    page.setDefaultTimeout(20000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => {
      if (/^https?:/.test(req.url())) requests.push(req.url());
    });
    await page.clock.setFixedTime(initialElements().epoch + (expired ? 8 : 1) * 86400000);
    // The Playwright engines open the real file. Externally supplied
    // Chromium may disallow local navigation through managed policy.
    if (engine === chromium && process.env.CHROMIUM_PATH) await page.setContent(await readFile(file, 'utf8'));
    else await page.goto(file.href);
    await page.waitForSelector('#viewport.ready');
    await page.waitForSelector('#station');
    await checkTypography(page);
    assert.equal(await page.textContent('#status'), expired ? 'Replay' : 'Estimated');
    await page.click('nav [data-open="about"]');
    await page.waitForSelector('#offline-help');
    assert.equal(await page.getAttribute('#get-record', 'href'), 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=CSV');
    if (!expired) {
      const fixture = new URL('../tests/fixtures/iss.csv', import.meta.url);
      await page.setInputFiles('#orbit-file', {
        name: 'iss.csv', mimeType: 'text/csv', buffer: await readFile(fixture)
      });
      await page.waitForFunction(() => document.querySelector('#source').textContent.includes('Imported orbit file'));
    }
    await page.click('#about .close');
    await page.click('[data-mode="map"]');
    await page.waitForSelector('#workspace[data-view="map"] #station');
    await page.click('#location-button');
    await page.fill('#location-search', 'Paris, TX');
    await page.waitForSelector('#results button');
    assert.equal(await page.isVisible('#online-search'), false);
    await page.locator('#results button').first().click();
    assert.match(await page.textContent('#location-name'), /Paris, TX/);
    await page.click('nav a[href="#sky"]');
    if (expired) await page.click('#example-start');
    await page.waitForSelector('#moon');
    assert.equal(await page.isVisible('#sky-calendar'), !expired);
    assert.equal(await page.isVisible('#sky-share'), false);
    assert.equal(await page.isVisible('#sky-clouds'), false);
    assert.equal(await page.isVisible('#example-banner'), expired);
    assert.equal(await page.isVisible('#watch-open'), !expired);
    if (!expired) {
      await page.click('#watch-open');
      await page.click('#watch-red');
      assert.equal(await page.isVisible('#watch.red #watch-direction'), true);
      await page.click('#watch .close');
    }
    await page.click('#sky-play');
    await page.waitForFunction(() => document.querySelector('#sky-time').textContent.includes('30×'));
    await page.click('nav a[href="#passes"]');
    await page.waitForSelector('summary');
    assert.equal(await page.textContent('#pass-title'), expired ? 'Example passes' : 'Upcoming passes');
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log(engine.name() + ' passed current and expired single-file tests with zero external requests.');
} finally {
  await browser.close();
}
