#!/usr/bin/env node
// The transparent header mark is the single source for every installed icon.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const asset = name => fileURLToPath(new URL(`../public/${name}`, import.meta.url));
const mark = readFileSync(asset('iss-icon.svg'), 'utf8');
const ink = '#0b101a';
const tile = mark.replace('</title>', `</title>\n  <rect width="100" height="100" rx="23" fill="${ink}"/>`);
writeFileSync(asset('iss-icon-ios.svg'), tile);
writeFileSync(new URL('../iss-icon-ios.svg', import.meta.url), tile);

const brand = new URL('../docs/brand/', import.meta.url);
mkdirSync(brand, { recursive: true });
const light = mark.replaceAll('#fafaf6', ink);
const mono = light.replaceAll('#ff8343', ink), white = mono.replaceAll(ink, '#ffffff');
writeFileSync(new URL('on-light.svg', brand), light);
writeFileSync(new URL('ink.svg', brand), mono);
writeFileSync(new URL('white.svg', brand), white);

const targets = [
  // iOS supplies its own corner mask. Keep the edges opaque.
  ['../docs/brand/iss-observer-1024.png', 1024],
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  // The artwork fits inside the maskable 40% safe radius at 84% scale.
  ['icon-maskable-512.png', 512, 0.84],
  ['favicon-96.png', 96],
  ['favicon-32.png', 32],
  ['favicon-16.png', 16]
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [name, size, scale = 1] of targets) {
    const rounded = name.startsWith('favicon');
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<!doctype html><style>
      body { margin: 0; background: ${rounded ? 'transparent' : ink} }
      svg { display: block; width: 100vw; height: 100vh; transform: scale(${scale}) }
    </style>${rounded ? tile : mark}`);
    await page.screenshot({ path: asset(name), omitBackground: rounded });
    console.log(`✓ ${name} (${size}×${size})`);
  }
  // The standalone kit also includes transparent, high-resolution marks
  // for use outside the PWA. Keep them out of the installed app's cache.
  const icons = new URL('../artifacts/icons/', import.meta.url);
  mkdirSync(icons, { recursive: true });
  await page.setViewportSize({ width: 1024, height: 1024 });
  for (const [name, svg] of Object.entries({ Icon: tile, 'on-dark': mark, 'on-light': light, ink: mono, white })) {
    await page.setContent(`<!doctype html><style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
    await page.screenshot({ path: fileURLToPath(new URL(name + '.png', icons)), omitBackground: true });
  }
} finally {
  await browser.close();
}
