# Assets and data

## Earth

- [Solar System Scope](https://www.solarsystemscope.com/textures/) Earth day, cloud and night maps are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The 8K sources were resized to 4096 × 2048, transcoded to WebP and are composited with custom shading at runtime. Credit applies to the globe and map in app screenshots as well.
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) public domain geography supplies the borders (1:110m via world-atlas) and [populated places](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_populated_places_simple.zip) (1:10m). The city data contains the place name, country, latitude and longitude, sorted by population.
- User-initiated online searches use [Nominatim](https://nominatim.org/) and [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the Open Database License. No OSM tiles or place database are packaged.
- ISS orbital elements come from [CelesTrak](https://celestrak.org/) and [Where the ISS at?](https://wheretheiss.at/w/developer). The backup ISS record in src/lib/elements.js is credited to CelesTrak.

## Interface and software

- [Inter](https://rsms.me/inter/) and [IBM Plex Mono](https://github.com/IBM/plex) are distributed via Fontsource under the SIL Open Font License 1.1.
- [Lucide](https://lucide.dev/license) icons use the ISC license and include Feather-derived icons under MIT.
- [world-atlas](https://github.com/topojson/world-atlas) and [topojson-client](https://github.com/topojson/topojson-client) use the ISC license.
- [satellite.js](https://github.com/shashwatak/satellite-js) uses MIT and [SunCalc](https://github.com/mourner/suncalc) uses BSD-2-Clause.
- [Vercel Analytics](https://github.com/vercel/analytics) uses MPL-2.0.

The production build includes the dependency license texts in /licenses.txt.

## Original artwork

The new ISS Observer logo, app tile, station marker and dusk illustration are original SVGs under the repository's [MIT license](LICENSE). The PNG app icons are generated from public/iss-icon-ios.svg with `npm run icons`.
