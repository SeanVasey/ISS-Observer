# ISS Observer release checks

The original checks used the [2.2.0 application](https://github.com/SeanVasey/ISS-Observer/tree/8f12f3a34b511169b272595e83280b4462c7e855) on Linux. The sections below also cover the logo, typography, pass link and recommendation updates through 2.3.2. Browser tests use a fixed ISS record and simulated provider replies. The [research report](RESEARCH.md) describes separate checks of the providers and the limits of orbital predictions.

## Viewing recommendations in 2.3.2

A 320 × 568 Chromium session on 2.3.1 followed two Seattle windows from a local copy of the production app with the device set to Auckland time. The Roboto Flex timer had the same width in 253 samples, including both countdowns and fades. The next prediction after the second fade exposed a problem with using the earliest window alone.

In the [fixed scenario](../scripts/research/case.json), the Seattle window at 03:52 PST on 22 December lasts 0.849 seconds with a visible peak of 0.053°. The next window at 05:25 lasts almost four minutes and reaches 26°. Chromium, Firefox and WebKit opened the longer opportunity from the tracker. The earlier one remained available in the Visible list, Sky view and Watch pass. The calendar description included the warning.

The 5° and 30-second cutoffs are recommendations for finding a moving object. They leave the elevation control, geometric pass times and all computed windows intact. Tests also cover an active pass, two windows within one pass, a forecast with only low windows, the exact cutoffs and a 16-second Sydney window above a 20° obstruction.

A 4.77° peak over Tokyo and a 29.6-second window near New York test the display at the recommendation boundaries. A direction below 5° must stay below 5° in the guide and calendar. A duration below 30 seconds must also remain below 30 seconds after formatting.

## Pass links in 2.3.1

On a local production build, Chromium, Firefox and WebKit each opened four example URLs. A complete pass link and an incomplete link with a place name skipped analytics. The two ordinary visits reported the page origin and path. None of the resource referrers included a query. The test intercepted the analytics script and inspected the URL locally, without transmitting an event.

The original navigation still sends the URL to the host. It can appear in browser history and server logs. Check the coordinates and name before sharing.

## Typography in 2.3.0

Chromium, Firefox and WebKit each rendered the tracker at 28 widths from 320 to 2560 CSS pixels. The station title occupied one line through 760 pixels and two above it. No tested width caused horizontal page scrolling. Substituting each digit from 0 to 9 left the same width in the clock, speed and countdown readings.

The browser checks load both the Latin and extended Latin files with networking disabled, including the characters in Łódź. They check for uppercase Oswald in headings and Roboto Flex in paragraphs, controls and readings.

## User journeys

| Check | Result |
| --- | --- |
| Earth without WebGL | Chromium rendered the textured globe and map, switched between them and recovered with vector geography when image loading failed. |
| Following the ISS | At 375 × 812, four 300× playback runs covered three simulated hours each. All 8,691 sampled frames kept the station marker inside the view and clear of the map toolbar. Each projection ran at its initial zoom and after seven zoom-in presses. |
| Location on a phone | At 375 × 568, a simulated Sydney fix moved the observer into view. Denial, unavailability and timeout messages fit within the visible picker. A canceled request or manual edit prevented late callbacks from overwriting the selection. |
| Location in an embedded view | With geolocation disallowed in a test frame, the picker offered a new tab without forwarding the shared coordinates. The local city search also worked with the device API absent. |
| Sighting | In Chromium, Firefox and WebKit, a Seattle forecast displayed the correct local cues when the device clock used Tokyo time. The tests covered the clear-sky limit, calendar reminder, location sharing, saved places and explicit cloud forecast consent. |
| Watch pass | All three engines crossed a forecast recalculation, appearance and fade in the same sighting. They handled a rejected screen wake request. Unit tests covered the 15-minute cutoff, system release and a late grant after cancellation. |
| Offline download | The GitHub ZIP was downloaded without credentials and extracted into a directory with spaces. Playwright Chromium 161, Firefox 162 and WebKit 27.2 opened the HTML directly with networking disabled. Importing a GP record, switching projections, selecting Sydney, watching a pass and using a dated example yielded no page errors or HTTP requests. |

The browser tests exercise browser engines and simulated viewports. They cannot establish that a physical GPS sensor, local permissions, battery management or the actual sky will behave the same way.

## Upgrading an installation

A two-tab Chromium test started from the original 1.4.2 service worker and assets, with a small registration page and the previous storage format. A separate run started from the 2.1 production build. The server returned HTTP 503 for one part of the new app during installation. The prior offline cache survived. After a retry the new worker waited until the final old tab closed, then activated and preserved an unrelated cache.

The migration retained an existing observer, a valid TLE, imperial units and the 12-hour clock. The previous simultaneous view setting opens the globe. The viewer can switch to the map. The new installation also loaded Sky view and Watch pass offline.

**Logo update in 2.2.1.** An additional test kept a 1.4.2 tab open while loading the redesign in a second tab. The original worker served the blue station for the new 2.2.0 header and About screen. A 2.0 preview also cached the install manifest. With content-based filenames for both the artwork and manifest, all 12 references in the page and manifest resolved to the current artwork while the old worker still controlled the tab. The browser suite also compares the installed icon bytes with the source files after an offline reload.

## Calculations and accessibility

- The JavaScript suite passed 89 tests in 2.3.2. The [Skyfield comparison](RESEARCH.md#reproduce-the-comparisons) matched 199 geometric passes and 50 predicted viewing windows across 12 sites. The separate sky chart check matched landmark availability for 96 site and time combinations.
- An axe-core 4.14.1 scan of 15 states in Chromium 156 reported no violations for the selected WCAG A and AA and best-practice rules. Checks covered the tracker, layers, location, settings, station, About, forecast, passes, a very low window, Sky view, Watch pass, red light, sharing and two mobile views. Automated checks do not certify accessibility.
- Clean builds on Node.js 22 and 24 produced identical hosted files and offline HTML. The install audit reported no known vulnerabilities in the tested lockfile.

## Verify a download

The two release ZIPs were compared byte for byte with their anonymous GitHub downloads. The SHA-256 values identify these specific release files. Run `sha256sum` or `shasum -a 256` on your download to compare it.

| File | SHA-256 |
| --- | --- |
| [Offline edition](downloads/ISS-Observer-Offline.zip) | `f1502d7acb9d88b722c679e001072466614f592b60c993f5486dccfb7bc54f68` |
| [Icon kit](downloads/ISS-Observer-Icons.zip) | `26cf339ece0d0b10308af949d9ef934deeb515961da6d1df9aac10ab023fed60` |

See the [build and test instructions](../README.md#verify-and-build) to run the automated checks. The release observations above also include manual inspection, accelerated playback and interrupted updates.
