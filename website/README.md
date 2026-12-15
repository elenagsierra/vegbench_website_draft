# VegBench explorer

[Open the dataset and leaderboard](https://elenagsierra.github.io/VegBench_release/)

The static site lives in `dist/`. It needs no backend, external fonts, or npm
installation. All browser asset paths are relative and support repository subpaths.

The overview contains an interactive vegetation hierarchy, California survey map,
and imagery gallery. Hover or tap a donut segment, use the vegetation menu, or focus
the donut and use arrow keys (left/right: siblings; up: parent; down: first child).
Escape or **Reset figure** restores all vegetation. The last selection stays visible
while browsing imagery. The gallery shows the 10 most common matching alliances
with an ellipsis and remaining count; the map highlights every matching survey.
The results figure and narrative placeholders remain available for paper content.

## Figure data and imagery

The overview uses the current paper cohort: **43,227 surveys, 359 alliances**, with
**43,076 mapped surveys**. Surveys without group labels or valid coordinates remain
in the donut, but have no map point. An explicit unclassified hierarchy preserves
missing labels. Full paths identify nodes, including an alliance recorded under
two different paths. The leaderboard retains its older aggregate data and controls.

The builder reads the local benchmark, paper map SVG, palette, boundary, and imagery
manifest. It recovers each hexagon's exact center from the paper map and checks its
survey assignment against an independent projected coordinate calculation. Source
files are never modified, and zero-shot data is excluded.

Each alliance has one NAIP/Sentinel-2 example pair from the same survey center and
target date. Among existing successful manifest entries, choose the pair maximizing
the minimum RGB valid-pixel fraction; ties use survey ID/date, target date, and tile
keys. A fully valid pair is optimal, so later candidates need no raster reads.
The hierarchy above each pair describes its pictured survey; when an alliance has
multiple hierarchy paths, a note explains any difference from the selected branch.

Previews are native 224 × 224 WebP: NAIP R/G/B in the byte range, Sentinel B4/B3/B2
with a fixed 0–0.3 reflectance stretch. Raster masks, declared nodata, `-9999`,
`-32768`, negative RGB, and nonfinite pixels are transparent. Labels show actual
acquisition dates (or composite ranges) and footprints: approximately **134.4 m**
for NAIP and **2.24 km** for Sentinel. These are different extents around one center.

`dist/data/figure/figure.json` contains hierarchy, map memberships and example URLs.
The map stores SVG display positions, without survey IDs or raw coordinate fields.
`verification.json` records input/preview checksums, coverage, map exclusions and
rendering settings. Private reproducibility details (selected survey IDs and tile
checksums) go to ignored `figure-selections.local.json`, outside published `dist/`.
The overview publishes individual survey locations as requested; the older
leaderboard bundle still contains only coarse geographic aggregates.

## Build and validate

From the repository root, using the project Python environment:

```bash
.venv/bin/python website/build_figure.py
.venv/bin/python -m unittest discover -s website -p 'test_*.py' -v
node website/explorer.test.mjs
node website/figure.test.mjs
python3 website/check_figure.py
```

The asset builder and publication check exit **2** for incomplete imagery coverage;
exit **1** indicates a build or asset-validation error. The publication check uses
only Python's standard library and requires no research inputs. Run it before
publishing `website/dist/`; a nonzero result blocks readiness. No deployment
configuration outside `website/` is changed by this work.

**Current publication blocker:** paired previews exist for **358/359 alliances**.
`Cassiope mertensiana` has no successful NAIP or Sentinel download in the supplied
manifest; both attempts failed with an invalid TLS CA certificate path. No new
imagery is downloaded by this builder. Once the source pair is supplied, rerun the
builder and checks; do not omit the alliance or substitute another alliance's image.

Optional browser checks use Playwright installed separately (no dependency is
added to the published site):

```bash
npm install --prefix /tmp/vegbench-browser playwright
PLAYWRIGHT_BROWSERS_PATH=/tmp/vegbench-browser/browsers /tmp/vegbench-browser/node_modules/.bin/playwright install chromium
VEG_BENCH_PLAYWRIGHT=/tmp/vegbench-browser/node_modules/playwright/index.mjs PLAYWRIGHT_BROWSERS_PATH=/tmp/vegbench-browser/browsers node website/browser.test.mjs
```

They serve temporary loopback-only URLs at `/` and `/VegBench/`, verify pointer,
keyboard, touch, image loading, and mobile width, and save screenshots in `/tmp/`.

Preview locally with `python3 -m http.server 8000 --directory website/dist`, then
open `http://localhost:8000`. Verify hover, keyboard, touch, and narrow layouts.

Code/design: MIT. Benchmark data and result tables: CC BY-NC 4.0.
