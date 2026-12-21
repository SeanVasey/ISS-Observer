// Usage: node scripts/generate-stars.mjs /path/to/bsc5-short.json
// Source and redistribution terms are listed in ASSETS_LICENSE.md.
import { readFileSync, writeFileSync } from 'node:fs';

const catalog = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const decimal = text => {
  const [d, m, s] = text.match(/[\d.]+/g).map(Number);
  return (text.startsWith('-') ? -1 : 1) * (d + m / 60 + s / 3600);
};

// Millidegrees (J2000) and hundredths of a visual magnitude. Names are
// only used for the brightest stars and Polaris.
const rows = catalog.filter(star => Number(star.V) <= 5)
  .sort((a, b) => a.V - b.V)
  .map(star => [
    Math.round(decimal(star.RA) * 15000), Math.round(decimal(star.Dec) * 1000),
    Math.round(Number(star.V) * 100),
    ...(star.N && (star.V < 1.7 || star.N === 'Polaris') ? [star.N] : [])
  ]);
writeFileSync(new URL('../src/assets/stars.json', import.meta.url), JSON.stringify(rows) + '\n');
