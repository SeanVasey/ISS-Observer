# Repository manifest

All paths are relative to the repository root. This is a Vite application with native JavaScript modules. Production files are generated into `dist/`. The single-file build is written to `artifacts/`. Both directories are ignored by Git.

## Application

| Path | Responsibility |
| --- | --- |
| `index.html` | Application shell, accessible controls, main views and dialogs |
| `src/main.js` | Navigation, settings, orbit lifecycle, telemetry and UI transitions |
| `src/style.css` and `src/sky.css` | Responsive layout, bundled variable fonts, dark palette and interactive sky chart |
| `src/lib/elements.js` | GP CSV and TLE validation, import, caching, refresh policy and dated fallback |
| `src/lib/orbit.js` | SGP4 propagation, position, local angles, illumination and revolution estimate |
| `src/lib/passes.js` and `src/lib/viewing.js` | 72-hour prediction, refined boundaries, clear-sky criteria, recommendations and observer cues |
| `src/lib/forecast-runner.js` and `src/lib/forecast-worker.js` | Background prediction, request coalescing and fallback |
| `src/lib/schedule.js` | Pass list, filters, live countdown, shared-pass selection and dated examples |
| `src/lib/sky.js`, `sky-chart.js` and `sky-data.js` | Sky playback, touch seeking, projection and astronomical landmarks |
| `src/lib/watch.js`, `wake-lock.js` and `src/watch.css` | Full-screen observing guide, viewing window clock, red lighting and opt-in screen wake lock |
| `src/lib/earth.js`, `paint-worker.js`, `texture.js` and `raster.js` | Lazy loading, optional OffscreenCanvas, pixel packing, projection and shading |
| `src/lib/projection.js` and `src/lib/camera.js` | Forward and inverse transforms, zoom anchoring, framing and line of sight |
| `src/lib/view.js`, `map-labels.js` and `regions.js` | Earth interaction, overlays, label placement, fallback geography and ground regions |
| `src/lib/timeline.js` and `src/lib/playback.js` | Time ruler and independent live, paused and accelerated states |
| `src/lib/location.js`, `gazetteer.js` and `storage.js` | Location dialog, local suggestions, saved places and storage fallback |
| `src/lib/clouds.js` and `src/lib/conditions.js` | Opt-in weather request, rounded cache cells and display |
| `src/lib/share.js` and `src/lib/calendar.js` | Share review, coordinate precision, link privacy, pass matching and calendar exports |
| `src/lib/format.js` | Units, times, time zones, compass headings and scores |

## Data and artwork

- `src/assets/earth.webp`, `lights.webp` and `clouds.webp` are the bundled Earth textures. `station.svg` and `dusk.svg` are original illustrations.
- `src/assets/borders.json` and `marine.json` describe approximate regions. `cities.json` supplies map labels and a compact search fallback. `places.json` adds time zones and wider city coverage. `stars.json` is the local sky catalog.
- `scripts/generate-borders.mjs`, `generate-marine.py`, `generate-places.mjs` and `generate-stars.mjs` rebuild these snapshots from [the documented sources](../ASSETS_LICENSE.md).
- `public/iss-icon.svg` is the transparent master. `scripts/generate-icons.mjs` generates the rounded SVG, Apple touch icon, maskable tile, installed-app PNGs, favicons and [brand assets](brand/README.md).
- `docs/licenses/bright-stars.txt` and notices collected at build time supply the third-party credits.

## Build and hosting

- `public/config.js` has the public endpoint and weather options. `.env.example` documents the optional production analytics setting.
- `public/manifest.json` defines install icons and shortcuts. `public/sw.js` is the service worker template. `vite.config.js` adds content fingerprints to the icon URLs, then injects the app version, static file list, notices and cache revision.
- `scripts/package-offline.mjs` produces the single-file tracker from the Vite build. `scripts/package-download.py` assembles [the offline download](downloads/ISS-Observer-Offline.zip) with the [icon kit](downloads/ISS-Observer-Icons.zip), illustrated brief, licenses and [instructions](downloads/READ-ME.txt).
- `scripts/build.mjs` and `scripts/serve.mjs` retain the original entry points using Vite. `vercel.json` configures the production build, response headers and routing.
- `_config.yml` and `pages.html` give the branch-based GitHub Pages site a static entry to the production tracker. Queries and unknown fragments stay on the original site.
- `package.json`, `package-lock.json`, `.editorconfig` and `.gitignore` define tooling and repository conventions.

## Verification

- [Release checks](VALIDATION.md) record the tested browsers, migration behavior, limitations and download checksums.
- `tests/` contains Node test suites for orbital data, projection, camera behavior, time controls, viewing windows, forecasts, calendar, weather, city search and sharing. `tests/fixtures/iss.csv` matches the research TLE.
- `scripts/research/` contains the input case, independent Python calculations, frozen references and JavaScript comparisons for both satellite passes and sky landmarks. [The research report](RESEARCH.md) explains the methods and limits. The [illustrated brief (PDF)](ISS-Observer-Research.pdf) summarizes the results.
- `scripts/smoke.mjs` checks the production app, offline cache, touch input and degraded operation. `scripts/field-smoke.mjs` exercises the full planning flow. `scripts/offline-smoke.mjs` tests the downloadable file with networking disabled.
- `scripts/assert-typography.mjs` checks the font files and styles in the installed and downloadable editions.
- `scripts/lint.mjs` checks module syntax. `.github/workflows/ci.yml` runs the release checks on pull requests and pushes to main.

## Project notes

- [README](../README.md), [changelog](../CHANGELOG.md), [asset credits](../ASSETS_LICENSE.md) and [license](../LICENSE)
- [Tracker](assets/tracker.png), [map](assets/map.jpg), [passes](assets/passes.jpg), [sky](assets/sky.jpg), [watch](assets/watch.jpg), [red light](assets/watch-red.jpg), [phone tracker](assets/mobile.jpg) and [phone sky](assets/mobile-sky.jpg) screenshots
- [Security reporting](../SECURITY.md), [code of conduct](../CODE_OF_CONDUCT.md), [engineering notes](../CLAUDE.md), [task history](../tasks/todo.md) and [lessons](../tasks/lessons.md)
