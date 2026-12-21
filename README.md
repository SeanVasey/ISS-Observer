# ISS Observer — VASEY/SPACE

<p align="center">
  <img src="public/iss-icon-ios.svg" alt="ISS Observer station, lens and orbit" width="112" />
</p>

[![CI](https://github.com/SeanVasey/ISS-Observer/actions/workflows/ci.yml/badge.svg)](https://github.com/SeanVasey/ISS-Observer/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-2.0.0-ff8b48)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-52cca5)](LICENSE)

Follow the International Space Station around Earth, explore its orbit and plan when to look up from your location. Both Earth views run without API keys, external tiles or WebGL.

![Tracker showing the ISS above the Pacific, the past and predicted orbit, a visibility countdown and the playback timeline](docs/assets/tracker.png)

Earth textures adapted from [Solar System Scope](https://www.solarsystemscope.com/textures/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Explore

- **Tracker** opens on the globe. Switch to **2D Map** for the ground track. The orange line shows the previous 47 minutes and the dashed line shows the following 47 minutes. Drag or use the arrow keys to explore. Pinch, use the wheel or press plus and minus to zoom. Home follows the ISS.
- **Map layers** controls the orbit, cloud texture, day and night shading, borders and city labels. The globe starts with studio lighting for readability. The map uses solar shading by default.
- **Playback** pauses or accelerates the simulation up to 300×. Drag the timeline to explore 90 minutes either side of now. **Go live** restores the current clock. Pass predictions always use the current time.
- **Observer location** accepts city suggestions, online searches, coordinates or your browser's location with permission. Seattle is the starting location. Saved locations stay on this device. Shared links include coordinates to four decimal places.
- **Passes** shows the next 72 hours in your device's time zone. Expand a pass for its elevation profile, visible interval, viewing directions, calendar file and share link. **Top picks** ranks up to three passes using visible elevation (50%), visible duration (30%) and darkness (20%).
- **About** shows the source and date of the orbital elements. **Settings** stores units, refresh interval, time format and the preferred Earth view.

## Run locally

Use Node.js 22.12+ and npm. Node.js 20.19+ in the 20.x line also works.

```sh
npm ci
npm run dev
```

Open [localhost on port 3000](http://localhost:3000). The tracker needs no credentials. To identify a production deployment to Nominatim, configure the optional contact email in [public/config.js](public/config.js). The email is public. See the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/).

## Verify and build

```sh
npm run lint
npm test
npm audit --audit-level=high
npm run build
npx playwright install chromium
npm run test:browser
npm run preview
```

The browser test launches its own Vite preview. Set `CHROMIUM_PATH` to use an installed Chromium executable. The test covers both Earth views with WebGL disabled, touch and keyboard interaction, pass sharing, calendar export, saved preferences, unavailable imagery, offline reload and expired elements.

Use `npm run icons` after editing [the master mark](public/iss-icon.svg). It regenerates the install icons, favicons, SVG colorways and the 1024 px tile. [Download the icon variants](docs/brand/README.md).

## Sources and accuracy

| Layer | Method and limitations |
| --- | --- |
| ISS position | [CelesTrak NORAD 25544](https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE) supplies two-line elements. [Where the ISS at?](https://api.wheretheiss.at/v1/satellites/25544/tles) is the fallback. The app validates the satellite number, checksums and propagation before replacing a record. Normal refresh is every 12 hours. |
| Calculations | satellite.js runs SGP4 locally. The display shows estimated geodetic coordinates in degrees, height in km or miles and inertial speed in km/h or mph. The orbit count extrapolates from the element set's epoch and mean motion. Maneuvers can change the actual track. |
| Viewing windows | Predictions sample every 20 seconds. The station must be above the horizon, outside Earth's cylindrical shadow and the observer's sun below −6°. SunCalc supplies local solar elevation. Weather, terrain and obstructions can still limit visibility. |
| Earth | Canvas 2D renders an orthographic sphere and an equirectangular map from the same local textures. North points up, east is positive and ±180° is the texture seam. The flat view stretches high latitudes. The globe hides points behind Earth and accounts for orbital altitude. Station and observer symbols keep their screen size. Clouds and background stars are illustrative. |
| Places | Natural Earth supplies local city suggestions and approximate borders. Only submitted place searches contact [Nominatim](https://nominatim.org/), limited to one request per second per tab. |

Production builds include a service worker that precaches the app, fonts, icons and imagery. After installation, a reload works offline. The app uses cached or bundled orbital elements if updates fail. Positions are labeled **Estimated** if a refresh fails or the elements are older than three days. Elements over seven days from the device clock are used only for a dated **Replay** at their epoch. Current forecasts are disabled until a fresh record arrives.

## Deployment and contributions

Deploy the Vite `dist/` directory at the root of an HTTPS site. [Vercel configuration](vercel.json) supplies the build command, security headers and asset caching. The analytics client is enabled when `VITE_VERCEL_ENV` equals `production`.

See the [repository manifest](docs/MANIFEST.md), [changelog](CHANGELOG.md), [asset licenses](ASSETS_LICENSE.md), [security guidance](SECURITY.md) and [code of conduct](CODE_OF_CONDUCT.md). Submit changes on a feature branch with the checks above passing. Code and original illustrations use the [MIT license](LICENSE).
