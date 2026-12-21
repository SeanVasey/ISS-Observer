// Keep shared borders topologically identical while simplifying the
// Natural Earth 1:50m data to match the maximum zoom of the local imagery.
import { writeFileSync } from 'node:fs';
import { presimplify, simplify } from 'topojson-simplify';
import { quantize } from 'topojson-client';
import atlas from 'world-atlas/countries-50m.json' with { type: 'json' };

const weighted = presimplify(atlas);
const simplified = simplify(weighted, 0.004);
const result = quantize(simplified, atlas.transform);
delete result.objects.land;
// A very small closed polygon may collapse to a pair of coincident endpoints.
// Keep the whole original arc for these islands.
for (const [index, arc] of weighted.arcs.entries()) {
  const [x, y] = arc[0];
  if (result.arcs[index].length < 4 && arc.at(-1)[0] === x && arc.at(-1)[1] === y) {
    result.arcs[index] = atlas.arcs[index];
  }
}
writeFileSync(new URL('../src/assets/borders.json', import.meta.url), JSON.stringify(result) + '\n');
