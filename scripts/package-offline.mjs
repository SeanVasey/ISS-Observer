// Package the already tested Vite output into one local document. Importing
// files across file: origins is restricted, so inline even the lazy modules,
// workers, licensed images, fonts, city index and third-party notices.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';

const read = name => readFileSync('dist/' + name, 'utf8');
const types = {
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.txt': 'text/plain', '.json': 'application/json'
};
const embed = name => 'data:' + types[extname(name)] + ';base64,' + readFileSync('dist/' + name).toString('base64');
const html = read('index.html');
const cssPath = html.match(/href="(\/assets\/[^"]+\.css)"/)?.[1];
const entry = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
if (!entry || !cssPath) throw new Error('Build the app before creating the offline package.');

const css = read(cssPath).replace(/\/assets\/[\w.-]+\.woff2/g, embed);
const result = await build({
  entryPoints: ['dist' + entry], bundle: true, minify: true, format: 'esm', write: false
});
const app = result.outputFiles[0].text
  .replace(/new URL\("(\/assets\/[\w.-]+-worker-[\w-]+\.js)",import.meta.url\)/g, (_, file) =>
    'URL.createObjectURL(new Blob([' + JSON.stringify(read(file)) + '],{type:"text/javascript"}))')
  .replace(/\/assets\/[\w.-]+\.(?:webp|json)/g, embed)
  .replace(/<\/script/gi, '<\\/script');
const output = html
  .replace(/ *(?:<link rel="(?:manifest|modulepreload|preload|stylesheet)".*|<script .*<\/script>)/g, '')
  .replace(/\b(src|href)="(\/(?:assets\/)?[\w.-]+\.(?:png|svg|txt))"/g, (_, attr, file) => attr + '="' + embed(file) + '"')
  .replace('id="licenses"', 'id="licenses" download="licenses.txt"')
  .replace('</head>', () => '<style>' + css + '\n[data-share],#sky-share{display:none!important}</style></head>')
  .replace('</body>', () => '<script>window.VASEY_CONFIG={localOnly:true,geocoder:"",weather:false}</script>' +
    '<script type="module">' + app + '</script></body>');

if (/\/assets\/[\w.-]+|(?:href|src)="\//.test(output)) {
  throw new Error('Offline file references a server asset. Check the Vite bundle layout.');
}
mkdirSync('artifacts', { recursive: true });
writeFileSync('artifacts/ISS-Observer.html', output);
console.log('Wrote artifacts/ISS-Observer.html (' + Buffer.byteLength(output) + ' bytes).');
