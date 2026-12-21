# ISS Observer — VASEY/SPACE

<p align="center">
  <img src="public/iss-icon-ios.svg" alt="ISS Observer, a station with a central viewing port and an orange orbit" width="108" />
</p>

[![CI](https://github.com/SeanVasey/ISS-Observer/actions/workflows/ci.yml/badge.svg)](https://github.com/SeanVasey/ISS-Observer/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-2.3.2-ff8b48)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-52cca5)](LICENSE)

Follow the International Space Station, find your next visible pass and see where to look in the sky. The globe and map work without an API key, a tile account or WebGL.

**[Open ISS Observer](https://iss-observer.vercel.app/)**

[Offline tracker and icons](docs/downloads/ISS-Observer-Offline.zip) · [Map](docs/assets/map.jpg) · [Pass planner](docs/assets/passes.jpg) · [Phone layout](docs/assets/mobile.jpg) · [Icon collection](docs/brand/README.md) · [Illustrated brief (PDF)](docs/ISS-Observer-Research.pdf) · [Research](docs/RESEARCH.md)

![The ISS above the South Pacific, with a globe, track, telemetry, pass countdown and time ruler](docs/assets/tracker.png)

Earth textures adapted from [Solar System Scope](https://www.solarsystemscope.com/textures/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The screenshots use a fixed December 2026 orbit and clock.

## Plan a sighting

1. **Choose a location.** Seattle is the starting point. Search 34,301 GeoNames cities offline, paste a latitude and longitude, select **Pick on Earth**, or tap **Use my location**. Keep the browser open for the permission prompt. If an embedded preview blocks location, open the tracker in a full browser. Save frequently used places with the star.
2. **Set your horizon.** In **Passes**, choose **Visible** and set **Clear sky above** to the lowest height you can see. For a row of trees, try 20°. The list includes very low and brief opportunities.
3. **Read the viewing window.** Expand a pass for directions, times and the full elevation curve. Orange marks the part that may be visible. The highest point of the entire flight can occur in Earth’s shadow. Check the time-zone label, especially when planning for another city.
4. **Open Sky view.** Hold your screen flat with north toward true north. The outer ring is the horizon and the center is overhead. Tap the path or one of the three cues, move the slider or play at 30×. A pass in progress can follow the current time.
5. **Take it outside.** Export a calendar event with an optional alert. The share dialog previews the coordinates, defaults to a nearby area and lets you omit the name. A shared horizon applies to that link. If you choose **Check clouds**, the tracker asks before requesting a forecast.
6. **Watch pass.** In Sky view, open a predicted visible pass. The countdown shows how long until the station appears, then follows its position and counts down to the fade. **Red light** tints this screen. **Keep awake** requests up to 15 minutes on supported devices and turns off when you leave, hide the page or reach the end of the viewing window.

**How recommendations work.** The tracker favors the earliest window lasting at least 30 seconds with a peak of 5° or higher. It says **Recommended pass** when an earlier window would be hard to spot. A sighting already in progress takes priority. **Top picks** ranks up to three qualifying passes by visible elevation (50%), viewing duration (30%) and darkness (20%). If all windows are very low or brief, both views still offer them with a warning.

![Sky view for Seattle showing a northbound landmark, the ISS viewing arc, appearance, highest point and fading cues](docs/assets/sky.jpg)

[Sky view on a phone](docs/assets/mobile-sky.jpg) · [Watch pass](docs/assets/watch.jpg) · [Red light](docs/assets/watch-red.jpg) · [Why Seattle’s 73° pass can be visible only below 10°](docs/RESEARCH.md#what-to-show-an-observer)

## Explore the orbit

| Control | What it does |
| --- | --- |
| **3D Globe** and **2D Map** | Show a rotating orthographic Earth with orbital altitude or the matching flat ground track. Orange traces the past 47 minutes and a dashed line covers the next 47. |
| Station and observer markers | Select the ISS for its ground region, range, direction and elevation. Select the blue pin to change your observing location. |
| Pan and zoom | Drag, pinch, use the wheel, or focus the view and use arrow keys and plus/minus. Home follows the ISS. When picking a spot, Enter chooses the crosshair and Escape cancels. |
| Map layers | Choose orbital path, day and night, cloud texture, borders and cities, or line of sight at your viewing limit. The sight line includes daylight. Each view remembers its own layers. |
| Time ruler | Explore 90 minutes either side of now. Pause or play up to 300×. **Go live** restores the current time. The pass planner keeps its own clock. |
| Settings | Pick metric or imperial units, 12/24-hour time, observer/device/UTC time zone, elevation limit, calendar alert, position interval and initial view. |

## Use it offline

Download the [single-file edition](docs/downloads/ISS-Observer-Offline.zip), extract the archive and open **ISS-Observer.html** in a recent desktop browser. It contains the Earth, city and star data and works without a server. The archive includes the illustrated brief and the [icon kit](docs/downloads/ISS-Observer-Icons.zip). Online search, cloud forecasts, automatic orbit downloads and link sharing are omitted in this edition.

A hosted production build can also be installed. Give the service worker time to finish its first download before going offline. **About** lists the orbit source and epoch. In either edition, **Import file** accepts one recent ISS GP CSV or two-line element set (TLE), with or without a name line. The file is read locally.

**Live** means an estimate for the present time from recently checked elements. **Estimated** indicates a local import, a failed or pending refresh, or an orbit over three days old. Beyond seven days, the tracker switches to dated **Replay**. Current predictions stop. **Explore example** lets you inspect 72 hours from the saved epoch, with calendar, sharing and weather actions disabled. Update the orbit before planning a real sighting.

## Development

Use Node.js 22.12+ and npm. The Node.js 20.x line is supported from 20.19. No keys or credentials are required.

```sh
npm ci
npm run dev
```

Open [localhost on port 3000](http://localhost:3000). Vite builds native JavaScript modules, Canvas 2D projections, a raster worker and an orbit prediction worker. A main-thread fallback supports browsers without worker capabilities. The sky module and city index load on demand. See the [repository manifest](docs/MANIFEST.md) for the source layout.

### Verify and build

The [release checks](docs/VALIDATION.md) include browser results, typography, upgrade behavior and checksums for both downloads.

```sh
npm run lint
npm test
npm run test:reference
npm audit --audit-level=high
npm run build:offline
npx playwright install chromium
npm run test:browser
npm run test:offline
npm run preview
```

- `npm run build` generates the hosted version in `dist/`. `npm run build:offline` also packages `artifacts/ISS-Observer.html`.
- `npm run test:reference` compares the forecast with frozen Skyfield results for 12 locations. The [research notes](docs/RESEARCH.md) include the comparisons, limitations, provider policies and reproduction steps.
- Browser tests use local provider fixtures. With the appropriate Playwright browser installed, run `TEST_BROWSER=firefox node scripts/field-smoke.mjs` or substitute `webkit`. The same selector works with `npm run test:offline`. The Playwright engines open the HTML directly. If you point `CHROMIUM_PATH` at a separate Chromium installation, the offline test mounts the same bytes in a blank page to accommodate managed browsers.
- `npm run icons` regenerates the [app artwork and colorways](docs/brand/README.md) from [one transparent SVG](public/iss-icon.svg).
- `npm run package:offline` uses Chromium and Python 3.11+ to rebuild the app, render the artwork and create the offline and icons-only ZIPs in `artifacts/`. The copies in `docs/downloads/` are the reviewed release files.

### Sources and limitations

| Layer | Model |
| --- | --- |
| Orbit | [CelesTrak GP](https://celestrak.org/NORAD/documentation/gp-data-formats.php) CSV with OMM-compatible fields for catalog 25544, with [Where the ISS at?](https://wheretheiss.at/w/developer) TLE fallback. Records must pass identity, epoch, format and propagation checks. |
| Position | satellite.js runs SGP4 locally. The display shows geodetic position, height, inertial speed and estimated revolutions counted at ascending nodes. Maneuvers can change a forecast. |
| Visibility | The station must clear the selected elevation with less than half the Sun eclipsed from the ISS. The observer’s Sun must be below −6°. Calculations assume sea level, no atmospheric refraction and clear skies. |
| Earth | North points up. East longitude is positive. Flat maps stretch high latitudes. The globe starts with studio lighting. **Day and night** uses the simulated Sun. The cloud texture and tracker star field are illustrative. |
| Sky | Astronomy Engine places the Sun, Moon, Venus, Jupiter and 1,630 catalog stars. Direction and elevation are available as text. Clouds, obstacles, glare and light pollution can still obscure a sighting. |

### Deploy and configure

Serve `dist/` at the root of an HTTPS site. [Vercel configuration](vercel.json) supplies build and caching settings. [Environment notes](.env.example) cover the optional analytics integration. Client configuration is public.

The [GitHub Pages address](https://seanvasey.github.io/ISS-Observer/) opens the same live app so that saved places, location permission and offline data use one origin. Pages uses Jekyll to publish [a small entry page](pages.html) in place of the unbuilt Vite source. It carries over the selected tab and drops query parameters, including coordinates. Share a sighting from the live app to include your chosen location. For a fork, change the destination in `pages.html` before enabling Pages.

- Use [public/config.js](public/config.js) to set a shared `elementsUrl` for a busier deployment. The default client checks every 12 hours while open, with a two-hour minimum and automatic pause for primary HTTP errors. Independent visitors need a coordinated cache to share a provider quota.
- City suggestions run locally. Only an explicit **Search online** action sends a query to the configured Nominatim-compatible endpoint. Follow the [public service policy](https://operations.osmfoundation.org/policies/nominatim/) or set `geocoder` to an empty string.
- MET Norway receives the rounded 0.1° location and IP only on an explicit forecast request. Results are reused for at least three hours. Set `weather: false` to turn off the option.
- Location, favorites and settings use browser storage. Shared URLs contain the chosen coordinates and can appear in server logs. Review the location before copying a link.
- Pass links open without Web Analytics. On other online visits the optional integration reports the page origin and path, omitting the query and fragment. Resource requests send at most the site origin as a referrer.

## Contributing

Use a feature branch and run the checks above. See the [changelog](CHANGELOG.md), [asset licenses](ASSETS_LICENSE.md), [security guidance](SECURITY.md) and [code of conduct](CODE_OF_CONDUCT.md). Original code and artwork use the [MIT license](LICENSE).
