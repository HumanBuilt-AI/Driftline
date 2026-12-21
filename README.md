# Driftline

[Open Driftline](https://driftline.humanbuiltai.work/)

Run `npm ci` and `npm run dev`. Use the local URL printed by Vite. For phone GPS, serve the build over HTTPS. Run `npm run build` to create the static site in `dist/`.

## Map

Houghton, Michigan is the starting view. Open the location menu to search or use device location. The browser remembers a searched place. With location permission already granted and no saved town, it checks GPS at startup. Weather requests send coordinates rounded to three decimal places. Terrain and vector providers receive tile requests. The app does not persist GPS coordinates.

The building button switches between the area view and a half-mile neighborhood. Drag to rotate and tilt, tap the compass to reset, or use arrow keys with the map focused. Tap a place to change the readout. Tap an unmarked point inside the ring for an interpolated estimate. Open the information panel for the current layer and sample details.

## Neighborhood snow globe

Tap **Snow Globe** below the map. On a supported phone over HTTPS, allow motion access if prompted, then shake the phone back and forth. A stronger shake lifts more snow. If you enter through a direct link, the logo or Settings, tap **Enable motion** first. Tap **Motion on** to turn it off. The choice lasts until reload. Sensor readings stay on the device and the globe stops listening when closed or when the page is hidden.

For Houghton and Hancock, the globe centers on the Portage Lake Lift Bridge and shows 0.34 miles on each side. A simplified model of the [lift span and towers](https://www.southlandholdings.com/featured-projects/portage-lake-lift-bridge/) follows the mapped crossing, with exaggerated vertical relief for legibility. GPS locations within 900 meters of the span also get this view. Other locations retain the half-mile neighborhood globe. Opening the globe leaves the main map and weather location unchanged.

Spread two fingers to zoom in, pinch to zoom out, or move both fingers together to explore the enlarged view. Reopening the globe restores the starting view. Drag with one finger to rotate, tap the globe, or use **Shake**. Arrow keys and Space also work. With Weather animation off, the snow changes position without animation and phone motion stays off.

## Data and limitations

- [Open-Meteo](https://open-meteo.com/en/docs) supplies model estimates for the center, 16 surrounding samples and up to six mapped places. Values between samples use inverse distance weighting. The color scale adjusts to the local range. Terrain lighting adds contrast independently. Neighborhood mode increases map detail without increasing weather resolution.
- The app requests new conditions every 15 minutes while visible. Hourly snowfall uses non-overlapping 24-hour periods ending or starting at the latest completed hour. Snow depth is a separate measurement. City search uses [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api).
- [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) provide elevation. The app scales vertical relief for readability. See [source attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). The bundled Houghton elevation grid stores tenths of a meter. The corresponding weather sample is dated in the interface and replaced on successful refresh.
- [OpenFreeMap](https://openfreemap.org/) provides [OpenMapTiles](https://openmaptiles.org/) data from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Street and building coverage varies. Neighborhood buildings are extruded footprints with approximate heights. WebGL 2 is needed for the full map.
- Before a public launch check provider limits and licensing, especially for commercial traffic. Several coordinates are requested per refresh.

## Checks

Run `npm test` for deterministic data tests. With the dev server running and Playwright Chromium installed, run `npm run test:browser` for a live-service smoke test. Set `CHROMIUM_PATH` to use an installed Chromium executable.

Run `node tests/phone-motion.mjs` against the same server for simulated phone sensor and permission checks. To check sensitivity on hardware, try a slow tilt, a short back-and-forth shake, then a stronger shake.

## Season Tracker

The selected map center (search, saved town or GPS) controls which button appears. Houghton is the initial map. Inside Michigan’s Upper Peninsula, the app shows the Keweenaw Snow Gauge. The local outline in `src/upper-peninsula.json` combines the 15 U.P. counties from the [2024 Census county boundaries](https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_county_500k.zip), simplified to about 100 meters. Shorelines and border locations are approximate.

Elsewhere, opening Season Tracker requests daily snowfall in centimeters from the [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api) for the map center, rounded to three decimal places. These are gridded estimates. The current and two preceding seasons run July–June in the north and January–December in the south. The comparison uses the same month and day in the previous season, with February 28 for leap day. The cutoff is the latest available completed local day. A gap within the series or a delay longer than a week shows a retry option. The latest successful result is cached in memory for an hour.

## Keweenaw Snow Gauge

Open the gauge below the map to compare the two seasons in the [county report](https://www.keweenawcountyonline.org/snowfall-full.php) with the [1978–79 record](https://www.visitkeweenaw.com/blog/post/keweenaw-snow-gauge/). Tap or focus a month for fresh snowfall. Each monthly chart scales to that winter’s peak month. The thermometer uses the same scale across seasons. The county measures new snow daily and moves the roadside marker in spring. These readings stay independent of the selected map location.

On opening, the app requests `/api/keweenaw` from Vercel or the local Vite server. The function verifies October–May totals and requests an hour of CDN caching. Both winters use the county’s running totals for the same calendar date, excluding later entries. February 29 uses February 28 of the prior year. From June through September the gauge compares completed winters. The displayed date is when the report was checked in Michigan. County publication can lag observations. A dated copy in `src/keweenaw.json` works offline and on static hosts without the function.

## Historical averages

On the current season tab, the mint circle shows the mean cumulative snowfall through the date displayed. The amber diamond marks last year. The graph shows last year and the 20-year average through the end of the season. This season stops at the latest reported date, which also sets the summary comparison and the initial graph cursor. Later dates show a dash for this season. Hover, tap, drag or use the arrow keys to inspect earlier days. The three lines use the same data as the totals above and require no additional requests. Each season has equal weight. On February 29, non-leap years contribute their totals through February 28.

- The county gauge uses the 20 winters from 2006–07 through 2025–26. Run `node scripts/build-average.js` to regenerate `src/keweenaw-average.json` from the county’s paired calendars. The script checks each day against both running totals and each final season total before writing.
- Season Tracker requests the preceding 20 seasons of ERA5 snowfall at the map center from [Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api). ERA5 has a coarser grid than some recent estimates. The app keeps up to eight averages in memory. Missing days within the historical seasons make the average unavailable while the recent seasons remain usable.

## Install icons

The blue Driftline D is available as an SVG, PNG and multi-size ICO favicon. The Apple touch icon is 180 pixels square. The web app manifest provides 192 and 512 pixel icons and a separate maskable 512 pixel version.

## Snow replay

Press play beside Hourly snowfall or drag across the historical chart. Keyboard users can focus the slider and use the arrow keys, Home, End, Space and Escape. Dry hours play faster. The timer integrates hourly snowfall from zero at the start of the window. Hourly weather follows the selected interval. The bundled offline sample only includes hourly snowfall.

Both terrain and roof caps sample one spatial field. Snow thickness is visually exaggerated. The replay describes modeled new snowfall, with no accounting for compaction, runoff, melting or clearing. Tap a marker or a point to inspect it. Drag horizontally to rotate, pinch to zoom, and move two fingers vertically to tilt.

The rolling temperature and wind readouts and the wind-driven canvas lines are native implementations inspired by the React Bits [Counter](https://reactbits.dev/components/counter) and [Threads](https://reactbits.dev/backgrounds/threads) demos. Disable Weather animation to suppress these ambient effects. Reduced-motion preferences set the initial default.
