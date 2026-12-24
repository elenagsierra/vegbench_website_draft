# VegBench explorer

[Open the dataset and results](https://elenagsierra.github.io/vegbench_website_draft/)

The static site lives in `dist/`. It needs no backend, external fonts, or npm
installation. All browser asset paths are relative and support repository subpaths.

The overview contains an interactive vegetation hierarchy, California survey map,
and imagery gallery. Hover or tap a donut segment, use the vegetation menu, or focus
the donut and use arrow keys (left/right: siblings; up: parent; down: first child).
Escape or **Reset figure** restores all vegetation. A small labeled ring guide in
the ocean gap at the map’s lower left emphasizes the selected hierarchy level.
On single-column mobile layouts, this guide moves beside the main donut. The last selection stays visible
while browsing imagery. The gallery shows the 4 most common matching alliances
with an ellipsis and remaining count; the map highlights every matching survey.
All sections share a full-width layout with small edge gutters. On desktop the
donut, map, and imagery sit in one row. The donut and map have matching heights. Four alliance cards form
a two-row, two-column grid containing 8 larger square NAIP/Sentinel thumbnails. Each
card has an expandable full hierarchy above the images; acquisition dates appear
on image hover and remain available to screen readers. Narrow screens stack the
figure panels while preserving the two-column gallery. The large header uses a
native SVG conversion of the original artwork, without a PDF viewer.
The results figure and table use measured fixed-imagery, full-budget predictions from models trained separately at each hierarchy rank.
## Figure 5 · Alliance recall

The responsive paper summary (`#results`) follows the vegetation explorer and
stays visible even if JavaScript is disabled. The separate alliance recall figure
(`#recall-figure`) links two scatterplots, a California map and imagery from the
pictured test surveys. Hover previews an alliance.
Click, tap or choose a name to pin it. Use the arrow keys on a plot to browse,
Enter to pin, or Escape to reset. The menu groups alliances with identical
scores. On small screens the A/B controls switch panels.

The builder reads PNGs directly from the two panel folders. It converts the
default galleries to lossless WebP at the original resolution.

- Panel A uses `panel_a_imagery/1023DH03_c7b5e266/` for Arthrocnemum subterminale.
  This site differs from the geographic medoid in the examples CSV. Include
  `naip.png`, `sentinel_feb15.png`, `sentinel_jun15.png` and `sentinel_oct15.png`.
  The gallery shows Sentinel-2 first, then NAIP. 
- Panel B uses `WRAA.075_f5f658fa/` and `WRAA.139_6680b429/` under
  `panel_b_imagery/` for Adenostoma sparsifolium. Each contains `naip.png`,
  `expert.png` and `expert_legend.json`.

The two model menus control the pictured surveys in both panels. A model is
shown as correct if it predicted the surveyed alliance in at least two of
three seeds. The builder recovers counts from the per-survey means in
`point_correctness.csv` using both model and imagery source. Expert maps use
the label at the survey center. Model choices leave alliance recall unchanged.

Rebuild from the website repository root using Python and Pillow with WebP support.

```bash
python3 website/build_recall.py /path/to/VegBench_camera_ready
```

The camera-ready directory should contain the following inputs.

- `figure5_top3/case_*.csv` and `figure5_top3/imagery/panel_{a,b}_examples.csv`
- `make_figures/` with the California boundary, formation palette, and
  `recreated_figures/tables/{benchmark,map_cohort,point_correctness}.csv`
- `panel_{a,b}_imagery/` with manifests, PNG crops and expert legends

The builder checks projected locations against the existing overview, joins
examples by survey ID and saves only display positions, summary statistics,
tile metadata and WebP thumbnails in `dist/data/recall/`. The 234 NAIP and 135
expert-map alliances have 14,322 and 4,294 test surveys respectively. Of the 135,
44 have a second site with contrasting patch purity. The 21 fully masked Sentinel
crops retain their acquisition dates and show 0% visible. The failed June download
for Acer negundo is stored as null and shown as unavailable. A partially masked
tile retains its transparency. Available dates and visible fractions appear on
hover or enlargement. Both panels use the min–max values from the top-three CSVs.

## Figure data and imagery

The overview uses the current paper cohort: **43,227 surveys, 359 alliances**, with
**43,227 mapped surveys**. Alliance palette colors match the outer donut ring;
hovering changes point opacity and size while preserving those colors; unselected
points dim to 4% opacity. The selected hierarchy is displayed in larger, bold text. The map
includes the 152 surveys without group labels, projected into the original paper
map frame. Only surveys without valid coordinates would lack map points. An explicit unclassified hierarchy preserves
missing labels. The corrected hierarchy has exactly one path for each of the
359 alliances. The results use the same current benchmark as the overview.

This standalone repository contains only the website and deployment workflows.
Research data remain in the sibling `../vegbench_test/` checkout. The builder reads
its benchmark, paper map SVG, palette, boundary, and imagery manifest. It recovers the original 43,075 hexagon centers from the paper map, checks their
survey assignments against an independent projection, and projects the 152
additional alliance-labeled surveys into the same map frame. Source
files are never modified, and zero-shot data is excluded.

Curated imagery pairs in `figure-examples.json` override automatic selection and
persist on rebuild. Artemisia uses a site 26.7 km from the Quercus agrifolia
example, replacing a pair whose center was only 337 m away.

Each alliance has one NAIP/Sentinel-2 example pair from the same survey center and
target date. Among existing successful manifest entries, choose the pair maximizing
the minimum RGB valid-pixel fraction; ties use survey ID/date, target date, and tile
keys. A fully valid pair is optimal, so later candidates need no raster reads.
The hierarchy above each pair describes its pictured survey.

Previews are native 224 × 224 WebP: NAIP R/G/B in the byte range, Sentinel B4/B3/B2
with a fixed 0–0.3 reflectance stretch. Raster masks, declared nodata, `-9999`,
`-32768`, negative RGB, and nonfinite pixels are transparent. Acquisition dates (or composite ranges) remain available on hover and to screen
readers. Small proportional scale bars show 50 m for NAIP and 1 km for Sentinel;
the full footprints are: approximately **134.4 m**
for NAIP and **2.24 km** for Sentinel. These are different extents around one center.

`dist/data/figure/figure.json` contains hierarchy, map memberships and example URLs.
The map stores SVG display positions, without survey IDs or raw coordinate fields.
`verification.json` records input/preview checksums, coverage, map exclusions and
rendering settings. Private reproducibility details (selected survey IDs and tile
checksums) go to ignored `figure-selections.local.json`, outside published `dist/`.
The overview and Figure 5 include survey locations. Figure 5 also shows expert-map labels and correctness for the pictured examples.

## Build and validate

From the `vegbench_website_draft/` repository root, validate the committed site
without research inputs, raster packages, or an npm installation:

```bash
python3 website/check_site.py
node --test website/explorer.test.mjs website/figure.test.mjs
python3 website/check_figure.py
```

`check_site.py` checks local HTML and module paths, asset integrity, and bundled
data. `check_figure.py` additionally requires complete paired imagery coverage;
exit **2** blocks publication when any alliance lacks a usable pair. Its
`--assets-only` option checks integrity without claiming publication readiness.
Both use Python's standard library. Current coverage is **359/359 alliances**,
with **718 RGB previews**, including `Cassiope mertensiana`.

To refresh the imagery and hierarchy locally, use the research environment and
source checkout explicitly (the default source is the sibling `vegbench_test`):

```bash
../vegbench_test/.venv/bin/python website/build_figure.py --research-root ../vegbench_test
../vegbench_test/.venv/bin/python -m unittest discover -s website -p 'test_*.py' -v
python3 website/check_site.py
python3 website/check_figure.py
```

`--research-root /path/to/research-checkout` supports other layouts. The builder
validates the required inputs before generating files; all output stays under
`website/`. It never downloads imagery or modifies the research checkout. Commit
the refreshed files under `website/dist/`; Actions validates and publishes these
bundled assets without running the research pipeline.

## Citations and acknowledgments

The **Data & citation** section includes citation downloads (BibTeX, RIS,
and plain text), a benchmark paper reference slot, source-credit
guidance, suggested wording, LaTeX/reference-manager instructions, and
acknowledgments. It is readable without JavaScript and links directly at
`#citations` and `#acknowledgments`.

The download cards link to `dist/ref/cdfw_bios_vegetation_datasets.bib`, `.txt`,
and `.ris`, which contain the original BIOS data source references. The LaTeX
template uses the actual bibliography filename and an example dataset key;
users should replace it with the sources they use. The benchmark paper reference
and BibTeX entry still need to be finalized in `dist/index.html` separately.

## GitHub Pages

In this repository's **Settings → Pages → Build and deployment**, set **Source**
to **GitHub Actions**. The workflow uploads `website/dist/` as the site root;
branch-based publishing cannot select that nested directory.
See [GitHub's publishing-source instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

- `.github/workflows/pages.yml` validates the static bundle and JS tests, then
  uploads it. Pushes to `main` and manual runs can deploy; pull requests only build.
  A strict complete-imagery check runs before configuring or deploying Pages.
- `.github/workflows/tests.yml` runs static validation, JS tests, and Chromium
  interaction tests at both `/` and `/vegbench_website_draft/`.
- Changes here replace the copied Python package workflows, which referenced
  `scripts/build_site.py`, a package manifest, and tests absent from this repository.

After committing and pushing, inspect the **GitHub Pages website** run in Actions.
The expected URL is `https://elenagsierra.github.io/vegbench_website_draft/`.
A green local build verifies assets and interactions; remote deployment also
requires the Pages source and `github-pages` environment permissions on GitHub.

## Browser checks and local preview

Optional browser checks use Playwright installed separately (no dependency is
added to the published site):

```bash
npm install --prefix /tmp/vegbench-browser playwright
PLAYWRIGHT_BROWSERS_PATH=/tmp/vegbench-browser/browsers /tmp/vegbench-browser/node_modules/.bin/playwright install chromium
VEG_BENCH_PLAYWRIGHT=/tmp/vegbench-browser/node_modules/playwright/index.mjs PLAYWRIGHT_BROWSERS_PATH=/tmp/vegbench-browser/browsers node website/browser.test.mjs
```

They serve temporary loopback-only URLs at `/` and `/vegbench_website_draft/`, verify pointer,
keyboard, touch, image loading, and mobile width, and save screenshots in `/tmp/`.

Preview locally with `python3 -m http.server 8000 --directory website/dist`, then
open `http://localhost:8000`. Verify hover, keyboard, touch, and narrow layouts.

Code/design: MIT. Benchmark data and result tables: CC BY 4.0.

## Measured hierarchy results

The hierarchy figure and table use completed `fixed_all_years`, 100% budget
runs from the sibling research checkout: 897 runs and three seeds per
model/input/method/rank configuration. Each of the seven displayed ranks has
32 linear-probe/supervised-image configurations; Alliance additionally has
75 configurations using the other probe methods. Both offer AA and stratified
cohorts; selecting a cohort updates both views. The complete partitions contain
9,885 and 4,578 surveys respectively; eligible support varies by rank.
The figure offers 32 linear-probe/supervised-image configurations. Its seven default
columns are AlphaEarth, DINOv3-Sat · NAIP, OlmoEarth v1.3, TESSERA,
DINOv3 · NAIP, ResNet-50 · NAIP, and ViT-Large · NAIP, in that order.
The aggregate table defaults to all 32 Alliance configurations and offers all
seven ranks. Alliance also offers MLP, random forest, and nearest-neighbor results.

The figure hides the unclassified formation-class branch. Full-row tints lighten
from formation class to alliance; numbered rank labels, indentation, and stronger
top-level separators reinforce the hierarchy without changing the score colors.
All underlying scores remain in the data bundle and aggregate metrics.

Each figure row uses predictions from the model trained directly at that row's
rank: formation class, formation subclass, formation, division, macrogroup, group,
or alliance. Coarse-rank predictions are never inferred from Alliance predictions.
**Accuracy** is recall for that vegetation class (correct / ground-truth support),
and **F1** includes false positives from other classes. Values are seed means;
score tooltips and accessible labels include support and sample standard
deviation. Classes with no test support show a dash; measured zeros remain zero.
Missing parent annotations are excluded at the corresponding rank. These are
direct evaluations with each rank's own labeled, training-covered test cohort.
The table shows exact accuracy and balanced accuracy (mean recall over
training-covered test classes) at every rank, and hierarchical accuracy (the
research AA score divided by five) for Alliance, with sample standard deviations
across seeds.

Published bundles are `dist/data/results.json` (table),
`dist/data/results-preview.json` (measured hierarchy; historical filename), and
`dist/data/results-verification.json` (source checksums and numerical checks).
The older `benchmark.json` remains only as legacy map/taxonomy data and is not
loaded by the results UI. No research paths or individual predictions are exported.

Rebuild with the research environment, from `vegbench_test/`:

```bash
uv run ../vegbench_website_draft/website/build_results_preview.py
uv run python -m unittest discover -s ../vegbench_website_draft/website -p test_build_results_preview.py -v
node --test ../vegbench_website_draft/website/results-tree.test.mjs ../vegbench_website_draft/website/explorer.test.mjs
python3 ../vegbench_website_draft/website/check_site.py
```

The builder validates suite/benchmark identity, exact full-budget training IDs,
training and test labels, test cohort membership, class vocabularies, hierarchy
compatibility, and complete three-seed coverage before writing bundles. For every
linear/image run, rank, and cohort it independently reconciles per-class recall
and F1 with the shared aggregate evaluator. Publication requires complete
three-seed coverage at every displayed rank/model/input, with no rollup fallback.
`--research-root` and `--output-dir` support other checkouts and temporary validation exports. It never trains models or changes
research inputs. All site validation works from the bundled assets alone.
