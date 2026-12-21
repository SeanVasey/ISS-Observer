import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { defineConfig } from 'vite';
import manifest from './package.json' with { type: 'json' };

const external = ['#wasm-single-thread', '#wasm-multi-thread'];
const isArtwork = file => /\.(png|svg)$/.test(file);

export default defineConfig({
  server: { port: 3000 },
  // Only the scalar SGP4 API is used. Avoid building satellite.js bulk
  // propagation workers before Rollup removes their unused dynamic imports.
  build: {
    rollupOptions: {
      external,
      output: {
        manualChunks: { boundaries: ['./src/assets/borders.json'], labels: ['./src/assets/cities.json'] }
      }
    }
  },
  worker: { rollupOptions: { external } },
  preview: { port: 4173 },
  plugins: [{
    name: 'observer-version',
    transformIndexHtml: html => html.replace('__APP_VERSION__', manifest.version)
  }, {
    name: 'precache-tracker',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_, bundle) {
      // A previous worker can still own this tab when the new HTML arrives.
      // Its cache-first icon URLs must never select a previous design.
      const html = bundle['index.html'];
      let install = await readFile('public/manifest.json', 'utf8');
      for (const name of (await readdir('public')).filter(isArtwork)) {
        const source = await readFile('public/' + name);
        const ref = this.emitFile({ type: 'asset', name, source });
        const original = JSON.stringify('/' + name);
        const versioned = JSON.stringify('/' + this.getFileName(ref));
        html.source = html.source.replaceAll(original, versioned);
        install = install.replaceAll(original, versioned);
      }
      // Some 2.0 workers cache the manifest itself. New pages need a fresh
      // URL, while existing installs can still check the original endpoint.
      const ref = this.emitFile({ type: 'asset', name: 'manifest.json', source: install });
      html.source = html.source.replace('"/manifest.json"', JSON.stringify('/' + this.getFileName(ref)));
      this.emitFile({ type: 'asset', fileName: 'manifest.json', source: install });
    },
    async writeBundle({ dir }, bundle) {
      const assets = Object.keys(bundle).filter(file => file.startsWith('assets/'));
      // Keep the public aliases available to old bookmarks without caching two copies.
      const filesInPublic = (await readdir('public')).filter(file =>
        file !== 'sw.js' && file !== 'manifest.json' && !isArtwork(file));
      const shell = ['index.html', 'licenses.txt', ...filesInPublic];
      const licenses = ['world-atlas', 'topojson-client', 'lucide', '@fontsource-variable/oswald',
        '@fontsource-variable/roboto-flex', 'satellite.js', '@vercel/analytics'];
      const texts = await Promise.all(licenses.map(async name => {
        const file = name === 'satellite.js' ? 'LICENSE.md' : 'LICENSE';
        return name + '\n' + await readFile('node_modules/' + name + '/' + file, 'utf8');
      }));
      // The npm astronomy-engine distribution embeds its MIT license.
      const sky = await readFile('node_modules/astronomy-engine/esm/astronomy.js', 'utf8');
      texts.push(sky.slice(0, sky.indexOf('*/') + 2));
      texts.push('Bright Star Catalog JSON\n' + await readFile('docs/licenses/bright-stars.txt', 'utf8'));
      texts.push('GeoNames city index, compacted and rounded. https://www.geonames.org/ (CC BY 4.0)\n' +
        'Earth imagery adapted from https://www.solarsystemscope.com/textures/ (CC BY 4.0)\n' +
        'Optional cloud forecasts rounded from MET Norway data (CC BY 4.0)\n' +
        'https://creativecommons.org/licenses/by/4.0/');
      await writeFile(dir + '/licenses.txt', texts.join('\n\n'));
      const worker = await readFile('public/sw.js', 'utf8');
      const files = [...assets, ...shell].sort().map(file => '/' + file);
      const revision = createHash('sha256').update(JSON.stringify(files)).update(worker);
      for (const file of shell) revision.update(await readFile(dir + '/' + file));
      await writeFile(dir + '/sw.js', worker
        .replace('/* build assets */', JSON.stringify(files).slice(1, -1))
        .replace('__REVISION__', manifest.version + '-' + revision.digest('hex').slice(0, 16)));
    }
  }]
});
