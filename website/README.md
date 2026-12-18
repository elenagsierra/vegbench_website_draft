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
The results figure and narrative placeholders remain available for paper content.

## Figure data and imagery

The overview uses the current paper cohort: **43,227 surveys, 359 alliances**, with
**43,227 mapped surveys**. Alliance palette colors match the outer donut ring;
hovering changes point opacity and size while preserving those colors; unselected
points dim to 4% opacity. The selected hierarchy is displayed in larger, bold text. The map
includes the 152 surveys without group labels, projected into the original paper
map frame. Only surveys without valid coordinates would lack map points. An explicit unclassified hierarchy preserves
missing labels. The corrected hierarchy has exactly one path for each of the
359 alliances. The results retains its older aggregate data and controls.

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
The overview publishes individual survey locations as requested; the older
results bundle still contains only coarse geographic aggregates.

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

The **Data & citation** section includes citation-file slots (BibTeX, RIS,
plain text, and a LaTeX sentence), a benchmark paper reference slot, source-credit
guidance, suggested wording, LaTeX/reference-manager instructions, and
acknowledgments. It is readable without JavaScript and links directly at
`#citations` and `#acknowledgments`.

The bibliography is pending: format cards are informational **Coming soon**
labels, with no download links or fabricated references. When references are
finalized, add the files under `dist/`, replace the pending cards with relative
download links, fill in the paper reference and BibTeX entry in `dist/index.html`,
and replace the commented LaTeX filenames with the actual filenames. Review the
source-credit guidance and suggested wording against the final bibliography.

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

Code/design: MIT. Benchmark data and result tables: CC BY-NC 4.0.

## Hierarchical results design preview

The results figure is a light-mode matrix with model columns and expandable
vegetation rows, from formation class through alliance. It supports Accuracy/F1,
expand/collapse all, vegetation search, and model checkboxes (at least one column
must remain selected). Sticky headers and a sticky hierarchy column keep the
matrix readable when scrolling on small screens. The original measured-results
table remains below it with its independent controls.

**The matrix currently uses illustrative values, not paper results.** Its real
hierarchy comes from the overview figure. Badges and a footnote identify the
synthetic scores; they are never substituted into the measured results table.

`dist/data/results-preview.json` is a separate bundle with `models`, hierarchy
`nodes`, and `values[nodeId][modelId]` containing `accuracy` and `f1` in 0–1 units.
Missing scores render as a dash. Real node-level evaluation exports can replace
this bundle later; overall aggregate scores cannot supply per-node values.
Regenerate the deterministic design fixture with
`python3 website/build_results_preview.py`, then test with
`node website/results-tree.test.mjs`. This command never reads prediction outputs.
