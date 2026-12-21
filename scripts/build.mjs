// Keep the original command usable. Vite resolves module imports, workers,
// license notices and the offline asset manifest in one production build.
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

await build({ root: fileURLToPath(new URL('..', import.meta.url)) });
