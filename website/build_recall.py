"""Build the Figure 5 website bundle from the camera-ready tables and panel imagery."""
import argparse
import csv
import json
import math
from collections import defaultdict
from pathlib import Path

from PIL import Image, ImageColor

DIST = Path(__file__).resolve().parent / 'dist'
OUTPUT = DIST / 'data/recall'
FORMATIONS = [
    ('Polar and high montane', '#56B4E9'), ('Aquatic vegetation', '#E69F00'),
    ('Rock vegetation', '#CC79A7'), ('Shrubland and grassland', '#0072B2'),
    ('Forest and woodland', '#D55E00'), ('Semi-desert', '#009E73'),
    ('Unclassified', '#888888'),
]
SOURCES = {'a': ['naip', 'sentinel_feb15', 'sentinel_jun15', 'sentinel_oct15'],
           'b': ['naip', 'expert']}
MODELS = {
    'global': {'alphaearth': 'AlphaEarth', 'olmoearth_v1_3': 'OlmoEarth v1.3',
               'tessera_v1': 'TESSERA'},
    'naip': {'crisp': 'CRISP', 'dinov3_sat': 'DINOv3-Sat', 'ResNet50': 'ResNet50'},
}
IMPUTED_DATES = {'sentinel_feb15': '2018-02-14', 'sentinel_jun15': '2018-06-14',
                 'sentinel_oct15': '2018-10-14'}

# These Figure 5 sites are shown on load and reset. Folder names are relative
# to the corresponding panel_*_imagery directory, in gallery order.
FEATURED = {
    ('a', 'Arthrocnemum subterminale'): ('1023DH03_c7b5e266',),
    ('b', 'Adenostoma sparsifolium'): ('WRAA.075_f5f658fa', 'WRAA.139_6680b429'),
}


def rows(path):
    with path.open(newline='', encoding='utf-8-sig') as f:
        yield from csv.DictReader(f)


def projection(root):
    # Use the same padded Web Mercator frame as build_figure.py. Check each
    # position against the overview before discarding survey IDs and coordinates.
    boundary = json.loads((root / 'make_figures/california.geojson').read_text())
    assert boundary['crs']['properties']['name'] == 'EPSG:3857'
    xy = [pt for f in boundary['features'] for poly in f['geometry']['coordinates']
          for ring in poly for pt in ring]
    xs, ys = zip(*xy)
    overview = json.loads((DIST / 'data/figure/figure.json').read_text())
    frame = overview['map']
    names = {n['id']: n['name'] for n in overview['nodes']}
    known = {(round(x, 2), round(y, 2), names[key]) for x, y, key in frame['points']}
    left, top = min(xs), max(ys)
    dx, dy = max(xs) - left, top - min(ys)

    def point(row):
        u = 6378137 * math.radians(float(row['longitude']))
        v = 6378137 * math.asinh(math.tan(math.radians(float(row['latitude']))))
        x = ((u - left) / dx + .018) * frame['width'] / 1.036
        y = ((top - v) / dy + .018) * frame['height'] / 1.036
        assert any((round(x + i, 2), round(y + j, 2), row['cleaned_MCVAlliance']) in known
                   for i in (0, -.01, .01) for j in (0, -.01, .01)), row['survey_point_id']
        return [round(x, 2), round(y, 2)]

    return point, [frame['width'], frame['height']]


def surveys(root, plotted):
    tables = root / 'make_figures/recreated_figures/tables'
    mapped = {r['survey_point_id'] for r in rows(tables / 'map_cohort.csv')}
    point, size = projection(root)
    by_name = defaultdict(dict)
    for row in rows(tables / 'benchmark.csv'):
        name, sid = row['cleaned_MCVAlliance'], row['survey_point_id']
        if row['split'] == 'test' and name in plotted:
            assert sid not in by_name[name]
            by_name[name][sid] = (point(row), sid in mapped, float(row['x']), float(row['y']))
    return by_name, size


def seed_hits(root):
    """Recover counts of correct seeds from the mean for each model and survey."""
    hits = defaultdict(dict)
    for row in rows(root / 'make_figures/recreated_figures/tables/point_correctness.csv'):
        label = MODELS.get(row['source'], {}).get(row['model'])
        if label is None:
            continue
        sid = row['survey_point_id']
        value = float(row['correct'])
        count = round(value * 3)
        if label in hits[sid] or not 0 <= count <= 3 or not math.isclose(value, count / 3, abs_tol=1e-7):
            raise ValueError(f'Invalid or duplicate three-seed result for {sid}, {label}')
        hits[sid][label] = count
    return hits


def example(directory, crops, record, panel, prefix, survey, hits, featured_folder=None):
    pos, _, x, y = survey
    sid = record['survey_point_id']
    site = dict(point=pos, tiles=[], hits={label: hits[sid][label]
                                          for group in MODELS.values() for label in group.values()})
    for source in SOURCES[panel]:
        key = record['survey_point_id'], source
        path = f'{prefix}-{source}.webp'
        if featured_folder and panel == 'a' and key not in crops:
            # The separately supplied PNGs have no manifest entries. Use the
            # correct survey center and never copy dates from the CSV medoid.
            with Image.open(directory / featured_folder / f'{source}.png') as image:
                image.save(OUTPUT / path, lossless=True, exact=True)
            tile = dict(file=path, paper=True, meters=2240 if source.startswith('sentinel') else 135)
            if sid == '1023DH03' and source in IMPUTED_DATES:
                tile.update(dates=[IMPUTED_DATES[source]], coverage=100, imputed=True)
            site['tiles'].append(tile)
            continue
        crop = crops[key]
        assert crop['alliance'] == record['alliance']
        assert abs(crop['x'] - x) < .1 and abs(crop['y'] - y) < .1
        # The downloader marks a fully masked scene as an error after saving
        # its preview and acquisition metadata. A failed request lacks both.
        masked = (source.startswith('sentinel_') and
                  crop.get('valid_pixel_fraction') == 0 and bool(crop.get('acquisition_dates')))
        if crop['status'] != 'ok' and not masked:
            assert source.startswith('sentinel_')
            site['tiles'].append(None)
            continue
        folder = directory / Path(crop['output_directory']).name
        if featured_folder and folder.name != featured_folder:
            raise ValueError(f'Expected {featured_folder} for {key}, found {folder.name}')
        with Image.open(folder / (source + '.png')) as image:
            if masked:
                assert image.getchannel('A').getextrema() == (0, 0)
            else:
                assert image.getbbox()
            if source == 'expert':
                pixels = image.convert('RGBA').getcolors(image.width * image.height)
                visible = {pixel[:3] for _, pixel in pixels if pixel[3]}
            if featured_folder:
                image.save(OUTPUT / path, lossless=True, exact=True)
            else:
                image.save(OUTPUT / path, lossless=source == 'expert', quality=88)
        tile = dict(file=path, meters=crop['side_m'])
        if featured_folder:
            tile['paper'] = True
        if source == 'expert':
            assert crop['patch_purity'] == record['map_purity_135m']
            legend = json.loads((folder / 'expert_legend.json').read_text())
            mapped = record['map_alliance']
            mapped_color = legend[mapped]['color']
            assert ImageColor.getrgb(mapped_color) in visible, (folder, mapped)
            survey_color = legend.get(record['alliance'], {}).get('color')
            if survey_color and ImageColor.getrgb(survey_color) not in visible:
                survey_color = None
            tile.update(correct=bool(float(record['map_correct'])), mapped=mapped,
                        pure=crop['patch_purity'] == 'pure',
                        color=survey_color, mappedColor=mapped_color)
        else:
            percent = 100 * crop['valid_pixel_fraction']
            tile.update(dates=sorted({d[:10] for d in crop['acquisition_dates']}),
                        coverage=percent if 0 < percent < .1 else round(percent, 1))
        site['tiles'].append(tile)
    return site


def build(root):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    stats = root / 'figure5_top3'
    tables = {'a': list(rows(stats / 'case_time_series_vs_naip.csv')),
              'b': list(rows(stats / 'case_expert_vs_time_series.csv'))}
    by_name, size = surveys(root, {r['alliance'] for r in tables['a']})
    palette = json.loads((root / 'make_figures/formation_hierarchy_palette.json').read_text())
    colors = {k: v.upper() for k, v in palette['formation_classes'].items()}
    colors['Unclassified'] = '#888888'
    hits = seed_hits(root)
    bundle = dict(size=size, formations=FORMATIONS,
                  models={source: list(group.values()) for source, group in MODELS.items()})
    for panel, table in tables.items():
        folder = root / f'panel_{panel}_imagery'
        manifest = json.loads((folder / 'manifest.json').read_text())
        crops = {(r['survey_point_id'], r['source']): r for r in manifest['crops']}
        examples = defaultdict(list)
        for record in rows(stats / f'imagery/panel_{panel}_examples.csv'):
            examples[record['alliance']].append(record)
        assert len(examples) == len(table)
        bundle[panel] = []
        for index, row in enumerate(table):
            name = row['alliance']
            group = by_name[name]
            sites = {sid: s for sid, s in group.items() if panel == 'a' or s[1]}
            assert len(sites) == int(row['n']) >= 5, name
            x = 'naip' if panel == 'a' else 'expert'
            result = dict(name=name, x=float(row[x]), y=float(row['temporal']),
                          yRange=[float(row['temporal_min']), float(row['temporal_max'])],
                          formation=[c for _, c in FORMATIONS].index(colors[row['formation_class']]),
                          points=[s[0] for s in sites.values()], training=int(row['training_count']))
            if panel == 'a':
                result['xRange'] = [float(row['naip_min']), float(row['naip_max'])]
            # Match the inset ordering in the paper when there are two sites.
            records = sorted(examples[name], key=lambda r: r['map_purity_135m'] != 'pure')
            featured = FEATURED.get((panel, name))
            if featured:
                ids = [site.rsplit('_', 1)[0] for site in featured]
                if panel == 'a':
                    records = [dict(survey_point_id=ids[0], alliance=name)]
                else:
                    assert [r['survey_point_id'] for r in records] == ids
            assert 1 <= len(records) <= (1 if panel == 'a' else 2)
            result['examples'] = [example(folder, crops, r, panel, f'{panel}{index}-{i}',
                                          sites[r['survey_point_id']], hits, featured[i] if featured else None)
                                  for i, r in enumerate(records)]
            bundle[panel].append(result)
        tiles = [tile for r in bundle[panel] for e in r['examples'] for tile in e['tiles']]
        print(panel, len(table), 'alliances,', sum(len(r['points']) for r in bundle[panel]),
              'surveys,', len(tiles) - tiles.count(None), 'tiles,', tiles.count(None), 'missing')
    (OUTPUT / 'recall.json').write_text(json.dumps(bundle, separators=(',', ':'), allow_nan=False))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path, help='Directory with figure5_top3, make_figures and panel_*_imagery')
    build(parser.parse_args().root)
