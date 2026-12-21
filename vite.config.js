import { readFile, writeFile } from 'node:fs/promises';
import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 3000 },
  preview: { port: 4173 },
  plugins: [{
    name: 'precache-tracker',
    apply: 'build',
    async writeBundle({ dir }, bundle) {
      const assets = Object.keys(bundle).filter(file => file.startsWith('assets/')).map(file => '/' + file);
      const licenses = ['world-atlas', 'topojson-client', 'lucide', '@fontsource-variable/inter',
        '@fontsource/ibm-plex-mono', 'suncalc', 'satellite.js', '@vercel/analytics'];
      const texts = await Promise.all(licenses.map(async name => {
        const file = name === 'satellite.js' ? 'LICENSE.md' : 'LICENSE';
        return name + '\n' + await readFile('node_modules/' + name + '/' + file, 'utf8');
      }));
      await writeFile(dir + '/licenses.txt', texts.join('\n\n'));
      const worker = await readFile('public/sw.js', 'utf8');
      const entry = Object.values(bundle).find(file => file.isEntry);
      await writeFile(dir + '/sw.js', worker
        .replace('/* build assets */', JSON.stringify(assets).slice(1, -1))
        .replace('__ENTRY__', entry.fileName));
    }
  }]
});
