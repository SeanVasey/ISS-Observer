// Check angular separation on the unit sphere, including azimuth wrap and
// landmarks near the zenith, where azimuth alone is poorly conditioned.
import { readFileSync } from 'node:fs';
import { referenceSky } from '../../src/lib/sky-data.js';
import { toDegrees, toRadians } from '../../src/lib/format.js';
import scenario from './case.json' with { type: 'json' };

const rows = JSON.parse(readFileSync(process.argv[2] || new URL('landmarks.json', import.meta.url)));
const errors = { Sun: [], Moon: [], Venus: [], Jupiter: [], stars: [] };
let missed = 0, extra = 0, phase = 0;
const separation = (point, [azimuth, elevation]) => {
  const a = Math.sin(toRadians(point.elevation - elevation) / 2) ** 2;
  const b = Math.sin(toRadians(point.azimuth - azimuth) / 2) ** 2;
  return toDegrees(2 * Math.asin(Math.sqrt(Math.min(1, a +
    Math.cos(toRadians(point.elevation)) * Math.cos(toRadians(elevation)) * b))));
};
for (const row of rows) {
  const [lat, lon] = scenario.locations[row.city];
  const app = referenceSky({ lat, lon }, new Date(row.time));
  phase = Math.max(phase, Math.abs(app.moon.phase - row.phase));
  for (const [name, angles] of Object.entries(row.objects)) {
    const solar = name === 'Sun' || name === 'Moon';
    const expected = angles[1] >= 0 && (solar || row.objects.Sun[1] < -2);
    const mark = app.objects.find(p => p.name === name);
    if (!mark && expected) missed++;
    if (mark && !expected) extra++;
    const point = solar ? app[name.toLowerCase()] : mark;
    if (point) (errors[name] || errors.stars).push(separation(point, angles));
  }
}
const summary = Object.fromEntries(Object.entries(errors).map(([name, values]) => [
  name, { count: values.length, maxDegrees: +Math.max(...values).toFixed(5) }
]));
console.log(JSON.stringify({ samples: rows.length, missed, extra, maxPhaseDifference: +phase.toFixed(6), summary }, null, 2));
if (rows.length !== Object.keys(scenario.locations).length * 8 || missed || extra || phase > 0.001 ||
    Object.values(errors).some(values => !values.length || Math.max(...values) > 0.05)) process.exitCode = 1;
