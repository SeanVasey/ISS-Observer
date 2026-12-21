// Usage: node scripts/generate-places.mjs <directory containing the unpacked
// GeoNames cities15000, countryInfo and admin1CodesASCII text files>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const lines = source => readFileSync(join(process.argv[2], source + '.txt'), 'utf8')
  .split(/\r?\n/).filter(line => line && !line.startsWith('#')).map(line => line.split('\t'));
const countries = new Map(lines('countryInfo').map(row => [row[0], row[4]]));
const regions = new Map(lines('admin1CodesASCII').map(row => [row[0], row[1]]));
const cities = lines('cities15000').sort((a, b) => Number(b[14]) - Number(a[14]));
const dictionary = new Map();
const code = text => {
  if (!dictionary.has(text)) dictionary.set(text, dictionary.size);
  return dictionary.get(text);
};

const names = new Set();
const repeated = new Set();
for (const row of cities) {
  const key = row[1] + ',' + row[8];
  if (names.has(key)) repeated.add(key);
  names.add(key);
}

const rows = cities.map(row => {
  const [, name, , , lat, lon, , , country, , admin] = row;
  let label = countries.get(country) || country;
  const region = regions.get(country + '.' + admin);
  if (country === 'US' && admin) label = admin + ', United States';
  else if (region && (country === 'CA' || repeated.has(name + ',' + country))) label = region + ', ' + label;
  return [name, Math.round(lat * 10000), Math.round(lon * 10000), code(label), code(row[17])];
});
const compact = { labels: [...dictionary.keys()], rows };
writeFileSync(new URL('../src/assets/places.json', import.meta.url), JSON.stringify(compact) + '\n');
