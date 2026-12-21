# ISS Observer identity

![The app tile and four versions of the mark on dark, light and orange backgrounds](variations.png)

[Download the complete icon kit](../downloads/ISS-Observer-Icons.zip) with SVGs, transparent 1024 px PNGs, the opaque app tile, favicons and platform sizes.

The central ring doubles as the **O in Observer** and the station’s viewing port. Two pairs of solar panels make the silhouette recognizable at small sizes. A break in the orange orbit lets the panels pass in front of it. The mark uses only flat fills and negative space.

| Use | Source |
| --- | --- |
| App tile with square corners | [Opaque 1024 × 1024 PNG](iss-observer-1024.png) |
| Rounded app tile | [SVG](../../public/iss-icon-ios.svg) |
| Transparent mark on dark backgrounds | [SVG master](../../public/iss-icon.svg) |
| Transparent mark on light backgrounds | [SVG](on-light.svg) |
| One color | [Dark ink](ink.svg) or [white](white.svg) |
| Installed app | [Apple touch](../../public/apple-touch-icon.png), [192 px](../../public/icon-192.png), [512 px](../../public/icon-512.png) or [512 px maskable](../../public/icon-maskable-512.png) |
| Browser tab | [16 px](../../public/favicon-16.png), [32 px](../../public/favicon-32.png) or [96 px](../../public/favicon-96.png) |

Use the opaque square artwork when a platform supplies its own clipping mask. The maskable icon has extra clearance for different Android launcher shapes. The identity uses orbital orange `#ff8343`, warm white `#fafaf6` and ink `#0b101a`.

The production build adds a content fingerprint to the icon URLs and install manifest. This keeps older installations from displaying the blue icon when a new page opens. The source filenames above remain available for direct downloads. Existing installs can also check `/manifest.json`. Run `npm run build` followed by `npm run test:browser` to check the installed artwork offline.

Edit the master, then run `npm run icons` to refresh the SVG colorways, app tiles and favicons. The script uses Playwright Chromium. Set `CHROMIUM_PATH` to use an installed executable. Artwork is available under the [project license](../../LICENSE).

## Typography

Use **Oswald** in uppercase for the wordmark, page and dialog headings, navigation and short section labels. Apply uppercase in CSS so the underlying text retains its natural spelling.

Use **Roboto Flex** for paragraphs, controls, readings and chart labels. Optical sizing adjusts the shapes for small labels and large timers. Tabular digits keep the countdown and telemetry steady as values change. Keep units such as km/h in their standard case.

Both fonts ship with the app and its [offline edition](../downloads/ISS-Observer-Offline.zip). The [tracker screenshot](../assets/tracker.png) shows the pairing at desktop size. The [phone layout](../assets/mobile.jpg) uses a single line for the station title. See [font credits](../../ASSETS_LICENSE.md#interface-and-software) for the licenses.
