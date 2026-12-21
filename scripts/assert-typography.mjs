import assert from 'node:assert/strict';

// Run without networking in both the installed and single-file editions.
// Computed styles alone would also pass if a font file had gone missing.
export async function checkTypography(page) {
  const { loaded, headings, body } = await page.evaluate(async () => {
    const loaded = await Promise.all(['Oswald', 'Roboto Flex'].map(async family => {
      const faces = await document.fonts.load('500 16px "' + family + '"', 'ISS Łódź');
      return faces.filter(face => face.status === 'loaded').length;
    }));
    const styles = selector => Array.from(document.querySelectorAll(selector), element => {
      const style = getComputedStyle(element);
      return [style.fontFamily.split(',')[0].replace(/["']/g, ''), style.textTransform];
    });
    return {
      loaded,
      headings: styles('h1, h2, h3, .brand, nav a, nav button, .telemetry dt, .next-label'),
      body: styles('body, p, dd, input, select, .switch button, #utc, #countdown, #watch-clock')
    };
  });
  assert.deepEqual(loaded, [2, 2], 'Latin and extended Latin fonts');
  assert.ok(headings.length && body.length);
  for (const style of headings) assert.deepEqual(style, ['Oswald', 'uppercase']);
  for (const style of body) assert.deepEqual(style, ['Roboto Flex', 'none']);
}
