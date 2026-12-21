# Selecting tools for ISS Observer

Reviewed 21 December 2026 for the single-station, browser-based tracker. This page records the decisions, measurements and limitations behind versions 2.1 and 2.2.

[Download the four-page illustrated brief (PDF)](ISS-Observer-Research.pdf) for the tool comparison, a Seattle sighting example and the validation results.

## Recommendation

Use **CelesTrak GP data and satellite.js** to compute the orbit locally. Draw Earth from bundled textures with **Canvas 2D** and use **Astronomy Engine** for sky references. Keep **Skyfield** outside the app as a second implementation for testing. A new user can move the globe, change to the map and plan a sighting without registering with a mapping service.

The most useful next infrastructure investment for a busy deployment is a shared, rate-limited orbit cache. A street map, full terrain renderer or live video layer would solve different problems and would increase the download or hosting requirements.

## What to show an observer

[NASA’s viewing FAQ](https://www.nasa.gov/missions/station/spot-the-station-frequently-asked-questions/) describes sightings by the direction and height of appearance and disappearance, duration and maximum elevation. These quantities matter more to someone outdoors than the instant the ISS crosses a geometric horizon.

For example, the first modeled viewing window in the Seattle test on 21 December starts at **04:39:03 PST**. The station rises at 04:30:08 and reaches 73.4° at 04:35:35, while still in shadow. The observer should look **east-northeast, about 9° up**, as it enters sunlight. A building blocking the first 10° of sky hides that entire sighting. The next opportunity clears that obstruction. This is why the app shows the viewing window first, draws the complete pass separately and supports a minimum elevation.

The model uses a geometric Sun altitude below −6°, at least the selected elevation, and less than half the solar disk eclipsed from the ISS. The horizon assumes sea level and no atmospheric refraction. These are app criteria. NASA’s notices can use different thresholds. Buildings, smoke, clouds, glare, brightness, parallax due to observer height and orbit maneuvers can all affect what you see.

### Reading a phone outdoors

The [US National Park Service](https://www.nps.gov/articles/000/astronomy.htm) recommends minimizing phone use and preferring red light to white when light is necessary. Watch pass gives the observer the bearing and countdown together, with optional red lighting. Lower the device brightness too. A CSS tint cannot dim system prompts or control the backlight.

The [Screen Wake Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API) can keep a visible page awake on supporting devices. The tracker only requests a lock after a tap and releases it after at most 15 minutes, on leaving the view, when the document is hidden or at the end of the selected viewing window. The platform may release or refuse it earlier. The user can retry, and the app never silently reacquires a lock.

The [Geolocation API](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition) needs a secure context, an allowed permissions policy and user permission. A browser or embedding app can block this even after sign-in. The tracker asks only on request. It uses local city data for the label, retains the reported position for predictions and offers local search, manual coordinates and the Earth picker as alternatives.

## The tool choices

| Need | Choice and reason | Alternative and trade-off |
| --- | --- | --- |
| A fresh orbit | [CelesTrak GP](https://celestrak.org/NORAD/documentation/gp-data-formats.php) for NORAD 25544, CSV with OMM-compatible fields. A single record can generate thousands of positions locally. [Where the ISS at?](https://wheretheiss.at/w/developer) supplies a secondary TLE. | [N2YO](https://www.n2yo.com/api/) provides position and pass endpoints but requires a key. [NASA’s trajectory](https://www.nasa.gov/spot-the-station/#TRAJECTORY) is useful for checking a prediction and for planned maneuvers. An operational implementation would need dependable ingestion, frame conversion and interpolation. |
| Position, shadow and viewing angles | [satellite.js 7.2](https://github.com/shashwatak/satellite-js/releases) supplies SGP4, GP and TLE ingestion, coordinate transforms, the solar vector and eclipse fraction. Typed input fields and propagation are validated before use. | [Skyfield](https://rhodesmill.org/skyfield/earth-satellites.html) has excellent independent event and astronomy routines. It needs Python and ephemeris files, which suit offline validation. A second runtime in the web app would cost more. |
| Globe and map | One georeferenced texture set and two projections. Orthographic inverse projection samples the sphere. Equirectangular projection shows the ground track. Both handle the date line. [OffscreenCanvas](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas) and dedicated workers move decoding, rendering and prediction off the main thread where available. | [Three.js](https://threejs.org/docs/pages/WebGLRenderer.html) supports a textured sphere without a map key. Its WebGL renderer needs WebGL 2. [CesiumJS](https://cesium.com/learn/cesiumjs/ref-doc/ImageryLayer.html) is compelling for detailed terrain and precision camera motion. You can supply your own imagery. [Cesium ion](https://cesium.com/learn/cesiumjs/ref-doc/Ion.html) access depends on the selected service. |
| Higher-detail cartography | [Natural Earth](https://www.naturalearthdata.com/) boundaries, local cities and marine areas are enough to orient a pass. A vector fallback works even if texture decoding fails. | [Leaflet](https://leafletjs.com/reference.html#imageoverlay) is a practical flat-map option. [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/guides/v5-to-v6-migration-guide/) with a licensed, self-hosted [PMTiles](https://docs.protomaps.com/pmtiles/) archive is a good future fit for streets or vector zoom. It needs GPU support and a host serving HTTP range requests. The [OSM public tile policy](https://operations.osmfoundation.org/policies/tiles/) rules out offline prefetching of those public tiles. |
| Sky landmarks | [Astronomy Engine](https://github.com/cosinekitty/astronomy/blob/master/source/js/README.md) rotates J2000 catalog vectors into the local horizon and computes the Sun, Moon, Venus and Jupiter. The [Bright Star Catalog](https://github.com/brettonw/YaleBrightStarCatalog) subset includes 1,630 stars down to magnitude 5. | A camera or phone compass overlay would need sensor permissions, calibration and an orientation fallback. The flat chart works with a physical compass and a keyboard. Magnitudes guide the symbol size. They do not predict local light pollution. |
| Place and time | A compact [GeoNames](https://www.geonames.org/export/) city index with [IANA time-zone IDs](https://download.geonames.org/export/dump/readme.txt) and browser [Intl.DateTimeFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat) supports daylight-saving changes. The app states when it uses device time. | Place names are resolved offline first. [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) is limited to intentional submitted searches. A [nearest-point offset or approximate zone lookup](https://github.com/photostructure/tz-lookup) can assign the wrong time on a border. For a custom point without a zone, choose device time or UTC. |
| Cloud outlook | [MET Norway Locationforecast](https://api.met.no/weatherapi/locationforecast/2.0/documentation) compact data supplies the closest modeled cloud percentage to each viewing peak. Cover is rounded, and the nearest sample must be within three hours. This is a local forecast, separate from the static globe clouds and the clear-sky viewing score. | [Open-Meteo](https://open-meteo.com/en/terms) is another good source. Its free endpoint restricts use to noncommercial projects. Review deployment terms before switching. |
| Reminders | [RFC 5545](https://www.rfc-editor.org/info/rfc5545/) calendar exports use UTC, UTF-8 folding, one event per viewing window and an optional display alarm. | Web push needs user permission, a sending service and subscription management. Calendar support varies by client. Refresh a saved event if the predicted time changes. |

## Evidence from this repo

### Same inputs, separate calculations

The fixed [scenario](../scripts/research/case.json) covers 12 locations from Quito to Longyearbyen, including Suva near the date line. It starts at 05:55 UTC on 21 December and runs 72 hours. Both predictions use the CelesTrak ISS TLE with epoch 20 December 2026 at 13:04:11.832 UTC. The comparison uses a zero-degree horizon.

Skyfield finds culminations, refines the horizon crossings and checks sunlight and solar altitude with JPL DE421. The app looks for peaks at 30-second intervals, refines each maximum, brackets both horizon crossings and solves lighting and elevation transitions separately. It includes a margin outside the requested period to avoid ending the last pass at the forecast boundary.

All **199 passes** matched, with no extra or missing passes. Both implementations found **50 viewing windows**. The table shows absolute differences between implementations using identical input elements. Both include SGP4. These numbers measure agreement between calculations and cannot establish timing accuracy against an observed sighting.

| Quantity | 2.0 median | 2.1 median | 2.1 95th percentile | 2.1 maximum |
| --- | ---: | ---: | ---: | ---: |
| Rise and set, 398 endpoints | 9.988 s | 0.005 s | 0.013 s | 0.036 s |
| Highest point, 199 times | 4.878 s | 0.056 s | 0.100 s | 0.106 s |
| Viewing window, 100 endpoints | 9.297 s | 0.009 s | 0.139 s | 0.288 s |
| Peak elevation | 0.0086° | 0.0005° | 0.0040° | 0.0130° |

The largest previous horizon difference was 262.822 seconds. That pass over Delhi crossed the end of the 72-hour window. We also propagated 12,961 positions at 20-second intervals with satellite.js 5.0.0 and 7.2.0. With the same TLE, their position vectors matched exactly in that run. The timing gains came from solving pass boundaries and fixing truncation.

### Sky landmarks

At three-hour intervals over the first day, we checked the chart at all 12 sites against [Skyfield’s apparent positions](https://rhodesmill.org/skyfield/positions.html). The test compares directions on the celestial sphere, including across north. Both calculations omit atmospheric refraction. Jupiter uses the JPL system barycenter for the reference. The four stars use the same rounded J2000 coordinates, without proper motion. This measures the sky rotation independently of the input catalog’s precision.

| Object | Directions compared | Largest separation |
| --- | ---: | ---: |
| Sun | 96 | 0.00059° |
| Moon | 96 | 0.00069° |
| Venus | 12 | 0.00086° |
| Jupiter | 41 | 0.00129° |
| Polaris, Sirius, Arcturus and Deneb | 135 | 0.00622° |

The Sun and Moon calculations include positions below the horizon. The other rows count only objects eligible for display. The two implementations agreed on which of the sampled objects to show in all 96 site and time combinations. The largest lunar illumination difference was 0.003 percentage points. A user’s compass alignment, buildings or refraction near the horizon can introduce much larger differences.

### Different orbit predictions

NASA’s [ISS Orbit Ephemeris Message](https://nasa-public-data.s3.amazonaws.com/iss-coords/current/ISS_OEM/ISS.OEM_J2K_EPH.txt) issued on 18 December 2026 at 16:54:39 UTC supplied a separate trajectory. The comparison evaluated SGP4 at the NASA sample times, transformed Skyfield’s geocentric output to EME2000 and measured three-dimensional separation in kilometers. Comparing native TEME and EME2000 vectors directly would be misleading.

| Period | NASA samples | Median separation | Maximum separation |
| --- | ---: | ---: | ---: |
| The 72-hour test window | 1,081 | 13.46 km | 26.45 km |
| First day after the element epoch | 360 | 4.89 km | 6.92 km |
| Four to seven days after the element epoch | 1,080 | 47.37 km | 70.28 km |

These are two predictions created at different times. No observed ground truth was available. The figures describe one case and cannot be generalized to other weeks or translated into a fixed lead time. Refresh before an important sighting. A reboost can invalidate prior forecasts.

On 21 December at 08:02 UTC the CelesTrak GP query for 25544 returned HTTP 200 with `Access-Control-Allow-Origin: *`. The CSV matched the bundled TLE in epoch and propagation fields. The [test fixture](../tests/fixtures/iss.csv) preserves that CSV with normalized line endings. The NASA text download returned HTTP 200 without a cross-origin read header. The secondary TLE and cloud services both supplied cross-origin headers. The secondary TLE was older than the bundled record, which is why the tracker checks the element epoch before accepting any replacement.

### Browser behavior

The app needs no WebGL context to display the globe. Chromium tests run with WebGL disabled. Chromium, Firefox and WebKit passed the same city, pass filtering, sky playback, shared-link, forecast privacy and time-zone scenarios using fixture responses. Browser-engine tests do not cover every physical device. In Chromium we also checked touch input, missing imagery, disabled workers, offline reload, a first offline visit to Sky view and the expired-data replay state.

In a phone-sized Chromium run with 4× CPU slowdown, a direct Sky view visit took about 5.4 seconds while the tracker eagerly decoded Earth images. After deferring that work and moving calculations off the main thread, the chart was ready in about 1.9 seconds. This is an observation from the development machine with local responses. Network and device performance will vary.

## Deployment limits

- [CelesTrak’s policy](https://celestrak.org/usage-policy.php) prefers CSV, limits GP downloads to one per update and calls for stopping on HTTP errors. Normal refresh runs every 12 hours while the app is open. A two-hour minimum applies to repeated checks, with [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) across tabs where available. A non-200 primary response pauses automatic requests to that provider. A browser-local cache cannot coordinate every visitor on a site.
- For a larger audience, configure `elementsUrl` in [public/config.js](../public/config.js) to point to a shared copy of that one record. A server should coalesce requests, enforce a single refresh cadence across visitors and regions, validate before replacing good data and serve the last known good record with its original epoch. [CDN caching](https://vercel.com/docs/caching/cache-control-headers) can reduce traffic but independent cache misses alone cannot guarantee the upstream limit.
- Public Nominatim has an application-wide one-request-per-second maximum. Autocomplete runs locally. For multiple users, use a managed geocoder with appropriate terms, coordinate requests centrally or set `geocoder` to an empty string. Device location and saved places are separate from online search.
- [MET Norway’s terms](https://api.met.no/doc/TermsOfService) permit simple cross-origin requests for low-volume sites identified by Origin. A request discloses the caller’s IP address and the rounded coordinates shown in the prompt. The tracker only checks on demand and honors a minimum three-hour reuse interval. For heavier use, add an identifying, caching proxy or disable the option with `weather: false`. The on-screen forecast is rounded and credited under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- A [service worker](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API) stores versioned same-origin app files. Orbit records use a separate validated cache. An expired record beyond seven days enables dated replay and optional historical examples only. An installed app can work offline. It can import a recent ISS record from a file, but cannot download fresh orbital elements or weather while disconnected.

## Reproduce the comparisons

Run `npm ci` and `npm run test:reference` to compare the current engine against the checked-in Skyfield [pass results](../scripts/research/skyfield.json) and [sky positions](../scripts/research/landmarks.json). The CI check allows up to one second and 0.05° of calculation differences for this scenario. It also checks event counts and window boundaries. No third-party network service is contacted during the test.

For a fresh independent calculation, use Python 3.11 or newer with the pinned [analysis packages](../scripts/research/requirements.txt). Put [DE421](https://ssd.jpl.nasa.gov/ftp/eph/planets/bsp/de421.bsp) and the [IERS Earth orientation data](https://datacenter.iers.org/data/9/finals2000A.all) in a separate local directory. The IERS file evolves as measurements replace predictions. The distributed Skyfield sample preserves the original result.

```sh
python3 -m venv .analysis
.analysis/bin/python -m pip install -r scripts/research/requirements.txt
OPENBLAS_NUM_THREADS=1 .analysis/bin/python scripts/research/reference.py /path/to/data > /path/to/data/reference.json
node scripts/research/compare.mjs /path/to/data/reference.json
OPENBLAS_NUM_THREADS=1 .analysis/bin/python scripts/research/reference-sky.py /path/to/data > /path/to/data/landmarks.json
node scripts/research/compare-sky.mjs /path/to/data/landmarks.json
.analysis/bin/python scripts/research/oem.py /path/to/data /path/to/data/ISS.OEM_J2K_EPH.txt
```

The NASA URL rolls forward. The OEM script requires a file covering the scenario. For a later NASA file, supply `--case` with a matching TLE and timestamps. The comparison only supports UTC, Earth-centered EME2000 state vectors in NASA’s text format. The original NASA file had SHA-256 digest `ffc7214b2db8a0b8560c06094478f857a6eed5d98293e9993070e0b84c17c183`.
