# Assets and data

## Earth and location

- [Solar System Scope](https://www.solarsystemscope.com/textures/) supplies the day, cloud and night textures under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The 8K originals were resized to 4096 × 2048, transcoded to WebP and combined with local shading. The credit also applies to Earth images in screenshots and the research brief.
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) provides public-domain geography. The country outlines come from [world-atlas](https://github.com/topojson/world-atlas) at 1:50m. The [marine polygons](https://naturalearth.s3.amazonaws.com/50m_physical/ne_50m_geography_marine_polys.zip) are simplified exterior rings at 1:50m. The [populated places](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_populated_places_simple.zip) are a population-ordered subset at 1:10m. Borders and region labels are approximate.
- [GeoNames](https://www.geonames.org/export/) supplies the additional city search data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [cities15000, countryInfo and admin1CodesASCII files](https://download.geonames.org/export/dump/readme.txt) were combined, sorted by population and compacted to city, area, rounded coordinates and IANA time-zone identifier. The index has 34,301 entries in this build.
- Explicit online searches use [Nominatim](https://nominatim.org/) by default. Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the Open Database License. The app ships without OSM tiles or an OSM place database.

## Orbit and sky

- [CelesTrak](https://celestrak.org/NORAD/documentation/gp-data-formats.php) supplies General Perturbations records for ISS catalog number 25544, including the bundled TLE and validation scenario. The CSV test fixture represents the same TLE. [Where the ISS at?](https://wheretheiss.at/w/developer) is the secondary TLE source.
- Sky view uses 1,630 entries with visual magnitude at most 5 from the Yale Bright Star Catalog, via [Bretton Wade’s JSON distribution](https://github.com/brettonw/YaleBrightStarCatalog). Positions are stored as J2000 millidegrees. Magnitudes are stored as hundredths. Only selected bright stars have labels. The [MIT notice](docs/licenses/bright-stars.txt) is included.
- Optional cloud cover comes from [MET Norway Locationforecast](https://api.met.no/weatherapi/locationforecast/2.0/documentation) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app rounds the point before requesting data and rounds the nearest forecast percentage for display. The static cloud texture is independent.
- [Skyfield](https://rhodesmill.org/skyfield/), JPL DE421, IERS Earth orientation data and NASA’s ISS orbit ephemeris are used for independent research. See [the comparison and sources](docs/RESEARCH.md). The large reference files are excluded from the application.

## Interface and software

- [Oswald](https://github.com/googlefonts/OswaldFont) and [Roboto Flex](https://github.com/googlefonts/roboto-flex) are distributed through Fontsource under the SIL Open Font License 1.1. Both editions bundle the Latin and Latin Extended variable fonts.
- [Lucide](https://lucide.dev/license) icons use the ISC license and include Feather-derived icons under MIT.
- [world-atlas](https://github.com/topojson/world-atlas), [topojson-simplify](https://github.com/topojson/topojson-simplify) and [topojson-client](https://github.com/topojson/topojson-client) use the ISC license.
- [satellite.js](https://github.com/shashwatak/satellite-js) and [Astronomy Engine](https://github.com/cosinekitty/astronomy) use the MIT license.
- [Vercel Analytics](https://github.com/vercel/analytics) uses MPL-2.0.

The production build collects the redistributed dependency notices in `/licenses.txt`. The single-file edition embeds the same notices. Open **About → Software licenses** to retrieve them.

## Original artwork

The [ISS Observer mark](public/iss-icon.svg), app tile, station marker and dusk illustration are original SVGs under the [project MIT license](LICENSE). Run `npm run icons` to regenerate the install artwork, favicons and [alternate marks](docs/brand/README.md).

## Rebuilding the data

The data snapshots are checked in. Normal builds need no external data services. To prepare a replacement snapshot, download the source files above, extract the GeoNames text files into one directory and run the applicable generator. The marine generator needs Python with `pyshp` and `shapely`. Inspect the diff and rerun the tests after regeneration.

```sh
node scripts/generate-borders.mjs
python3 scripts/generate-marine.py /path/to/ne_50m_geography_marine_polys.zip
node scripts/generate-places.mjs /path/to/geonames
node scripts/generate-stars.mjs /path/to/bsc5-short.json
```
