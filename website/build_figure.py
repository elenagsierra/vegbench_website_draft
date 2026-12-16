"""Build the offline overview figure without changing research inputs.

Run with the research Python environment, e.g.
../vegbench_test/.venv/bin/python website/build_figure.py --research-root ../vegbench_test.
Requires numpy, pandas, rasterio and Pillow from the project environment.
The exit status is 2 if complete imagery coverage is not ready for publication.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import copy
import csv
import hashlib
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

import numpy as np
import pandas as pd
from PIL import Image
import rasterio

WEBSITE = Path(__file__).resolve().parent
REPOSITORY = WEBSITE.parent
COLUMNS = ['Formation_Class', 'Formation_Subclass', 'Formation', 'Division', 'Macrogroup', 'Group', 'Alliance']
RANKS = ['Formation class', 'Formation subclass', 'Formation', 'Division', 'Macrogroup', 'Group', 'Alliance']
NS = {'s': 'http://www.w3.org/2000/svg'}
ET.register_namespace('', NS['s'])
ET.register_namespace('xlink', 'http://www.w3.org/1999/xlink')


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def date_key(value):
    return str(value).strip().split(' ')[0].split('T')[0]


def path_key(path):
    return hashlib.sha256(json.dumps(path, ensure_ascii=False).encode()).hexdigest()[:20]


def read_rgb(path, source, bands):
    """Return native RGB and a shared-channel validity mask; never stretch nodata."""
    wanted = ['R', 'G', 'B'] if source == 'naip' else ['B4', 'B3', 'B2']
    indexes = [bands.index(band) + 1 for band in wanted]
    with rasterio.open(path) as tile:
        if tile.shape != (224, 224):
            raise ValueError(f'Expected native 224 × 224 tile, got {tile.shape}')
        values = tile.read(indexes).astype('float32')
        valid = (tile.read_masks(indexes) > 0).all(axis=0)
        valid &= np.isfinite(values).all(axis=0)
        valid &= (values != -9999).all(axis=0) & (values != -32768).all(axis=0)
        if tile.nodata is not None:
            valid &= (values != tile.nodata).all(axis=0)
        valid &= (values >= 0).all(axis=0)
        bounds, crs = tuple(tile.bounds), str(tile.crs)
    ceiling = 255 if source == 'naip' else .3
    rgb = np.moveaxis(np.rint(np.clip(np.nan_to_num(values), 0, ceiling) / ceiling * 255).astype('uint8'), 0, -1)
    return rgb, valid, bounds, crs


def build_map(frame, output, figures, research_root):
    """Recover exact hexagon centers and order from the paper's SVG paths."""
    tree = ET.parse(figures / 'california.svg')
    original = tree.getroot()
    axes = original.find(".//s:g[@id='axes_1']", NS)
    rect = original.find('.//s:clipPath/s:rect', NS)
    viewbox = [float(rect.get(k)) for k in ('x', 'y', 'width', 'height')]
    boundary = axes.find("s:g[@id='_GeoPandasPolyCollection_1']", NS)
    patches = [node.find('s:path', NS) for node in axes.findall('s:g', NS) if re.fullmatch(r'patch_\d+', node.get('id', ''))]
    # Match map_read_survey_points/map_plot_map ordering, including tied counts.
    mapped = frame.loc[frame['Group'].str.strip().ne('')].copy()
    mapped['x_num'] = pd.to_numeric(mapped.x, errors='coerce')
    mapped['y_num'] = pd.to_numeric(mapped.y, errors='coerce')
    from pyproj import Transformer
    lon, lat = Transformer.from_crs(3310, 4326, always_xy=True).transform(mapped.x_num.to_numpy(), mapped.y_num.to_numpy())
    mapped = mapped.loc[np.isfinite(lon) & np.isfinite(lat) & (np.abs(lon) <= 180) & (np.abs(lat) <= 90)].copy()
    group_counts = mapped.Group.value_counts()
    mapped['group_count'] = mapped.Group.map(group_counts)
    mapped = mapped.sort_values('group_count', ascending=False, kind='stable')
    counts = mapped.Group.value_counts()
    groups = list(counts.sort_values(ascending=False).index)
    if len(groups) != len(patches):
        raise ValueError('SVG group count differs from benchmark; regenerate the paper SVG first')
    boundary_geometry = json.loads((research_root / 'make_figures/california.geojson').read_text())
    coordinates = []
    def collect(value):
        if isinstance(value[0], (float, int)):
            coordinates.append(value[:2])
        else:
            for child in value:
                collect(child)
    for feature in boundary_geometry['features']:
        collect(feature['geometry']['coordinates'])
    extents = np.asarray(coordinates)
    minimum, maximum = extents.min(axis=0), extents.max(axis=0)
    padding = (maximum-minimum)*.018
    low, high = minimum-padding, maximum+padding
    projector = Transformer.from_crs(3310, 3857, always_xy=True)
    maximum_error = 0
    points = []
    for group, patch in zip(groups, patches):
        members = mapped.loc[mapped.Group.eq(group)]
        subpaths = re.findall(r'M\s+.*?[zZ]', patch.get('d'), re.S)
        if len(subpaths) != len(members):
            raise ValueError(f'SVG point count differs for {group}')
        for (_, row), subpath in zip(members.iterrows(), subpaths):
            vertices = np.array([float(n) for n in re.findall(r'-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?', subpath)]).reshape(-1, 2)
            if len(vertices) not in (6, 7):
                raise ValueError('Expected closed hexagon in paper SVG')
            center = vertices[:6].mean(axis=0)
            projected = np.array(projector.transform(float(row.x), float(row.y)))
            expected = np.array([viewbox[0]+(projected[0]-low[0])/(high[0]-low[0])*viewbox[2],
                                 viewbox[1]+(high[1]-projected[1])/(high[1]-low[1])*viewbox[3]])
            maximum_error = max(maximum_error, float(np.abs(expected-center).max()))
            points.append([round(float(center[0]) - viewbox[0], 4), round(float(center[1]) - viewbox[1], 4), row['_leaf']])
    # Alliance coloring can include surveys omitted from the paper's group map.
    paper_point_count = len(points)
    additional = frame.loc[~frame.index.isin(mapped.index)].copy()
    for _, row in additional.iterrows():
        try:
            x, y = float(row.x), float(row.y)
        except ValueError:
            continue
        longitude, latitude = Transformer.from_crs(3310, 4326, always_xy=True).transform(x, y)
        if not np.isfinite([longitude, latitude]).all() or abs(longitude)>180 or abs(latitude)>90:
            continue
        projected = np.array(projector.transform(x, y))
        center = np.array([(projected[0]-low[0])/(high[0]-low[0])*viewbox[2],
                           (high[1]-projected[1])/(high[1]-low[1])*viewbox[3]])
        points.append([round(float(center[0]), 4), round(float(center[1]), 4), row['_leaf']])
    if maximum_error > .002:
        raise ValueError(f'SVG survey positions do not match the benchmark: {maximum_error} SVG units')
    svg = ET.Element(f"{{{NS['s']}}}svg", {'viewBox': ' '.join(map(str, viewbox)), 'role': 'img', 'aria-label': 'California boundary from the paper figure'})
    for definitions in original.findall('s:defs', NS):
        svg.append(copy.deepcopy(definitions))
    svg.append(copy.deepcopy(boundary))
    ET.ElementTree(svg).write(output / 'california.svg', encoding='unicode', xml_declaration=True)
    return {'width': viewbox[2], 'height': viewbox[3], 'points': points, 'radius': .837, 'maximum_position_error': maximum_error, 'paper_points': paper_point_count, 'additional_points': len(points)-paper_point_count, 'color_rank': 'alliance'}, len(frame) - len(points)


def build(output, research_root):
    benchmark = research_root / 'reproducability/a_make_benchmark/ii_split/benchmark.csv'
    figures = research_root / 'make_figures/data_figures'
    imagery = research_root / 'reproducability/b_generate_inputs/i_download_imagery/imagery'
    required = [benchmark, figures/'california.svg', figures/'tables/survey_formation_hierarchy_palette.json',
                research_root/'make_figures/california.geojson', imagery/'manifest.csv']
    missing_inputs = [str(path) for path in required if not path.is_file()]
    if missing_inputs:
        raise ValueError('Research inputs not found; set --research-root to the research checkout: '+', '.join(missing_inputs))
    overrides_path = WEBSITE / 'figure-examples.json'
    overrides = json.loads(overrides_path.read_text()) if overrides_path.is_file() else {}
    output.mkdir(parents=True, exist_ok=True)
    image_dir = output / 'imagery'
    image_dir.mkdir(exist_ok=True)
    frame = pd.read_csv(benchmark, dtype=str, keep_default_na=False)
    frame = frame.loc[frame.Alliance.str.strip().ne('')].copy()
    colors = json.loads((figures / 'tables/survey_formation_hierarchy_palette.json').read_text())
    palette = {tuple(n['path']): n['color'] for n in colors['nodes']}
    paths = []
    for row in frame[COLUMNS].itertuples(index=False, name=None):
        paths.append(tuple(value.strip() or f'Unclassified {RANKS[i].lower()}' for i, value in enumerate(row)))
    frame['_path'] = paths
    frame['_leaf'] = [path_key(p) for p in paths]
    counts = Counter()
    for path in paths:
        for depth in range(1, 8):
            counts[path[:depth]] += 1
    nodes = []
    for path, count in sorted(counts.items()):
        color = palette.get(path, '#9a9a9a')
        nodes.append(dict(id=path_key(path), parent=path_key(path[:-1]) if len(path)>1 else None,
                          name=path[-1], depth=len(path)-1, path=list(path), count=count, color=color))
    map_data, excluded = build_map(frame, output, figures, research_root)
    print(f'Hierarchy: {len(frame):,} surveys, {frame.Alliance.nunique()} alliances; map: {len(map_data["points"]):,} points', flush=True)
    # Manifest is append-only and includes retries. Keep successful candidates,
    # deduplicate equivalent tiles, and never let a later error hide a success.
    records = defaultdict(dict)
    survey_keys = {(str(r.SurveyID), date_key(r.SurveyDate)) for r in frame.itertuples()}
    with (imagery / 'manifest.csv').open() as stream:
        for row in csv.DictReader(stream):
            key = (row['SurveyID'], date_key(row['SurveyDate']))
            if key in survey_keys and row['source'] in ('naip', 'sentinel') and row['status'] == 'ok':
                records[(key, row['target_date'], row['source'])][row['tile_key']] = row
    candidates = defaultdict(list)
    for row in frame.itertuples():
        key = (str(row.SurveyID), date_key(row.SurveyDate))
        candidates[row.Alliance.strip()].append(key)
    # Access helper columns without namedtuple's underscore-field renaming.
    survey_paths = {(str(r['SurveyID']), date_key(r['SurveyDate'])): r['_path'] for _, r in frame.iterrows()}
    survey_centers = {(str(r['SurveyID']), date_key(r['SurveyDate'])): (float(r['x']), float(r['y'])) for _, r in frame.iterrows()}
    targets = defaultdict(set)
    for key, target, source in records:
        targets[key].add(target)
    examples, private_selections, missing, failures = {}, {}, [], []
    for index, (alliance, surveys) in enumerate(sorted(candidates.items())):
        choices = []
        for key in surveys:
            for target in sorted(targets[key]):
                naip = records.get((key, target, 'naip'), {})
                sentinel = records.get((key, target, 'sentinel'), {})
                for n in naip.values():
                    for s in sentinel.values():
                        choices.append((key, target, n['tile_key'], s['tile_key'], n, s))
        if alliance in overrides:
            requested = overrides[alliance]['tiles']
            choices = [choice for choice in choices if choice[2] == requested['naip'] and choice[3] == requested['sentinel']]
            if not choices:
                raise ValueError(f'Curated imagery pair is absent from successful manifest entries: {alliance}')
        # Evaluate in tie-break order. A fully valid pair is the global optimum,
        # so remaining tiles need not be read when its minimum fraction is 1.
        best = None
        seen = set()
        for key, target, nkey, skey, n, s in sorted(choices, key=lambda c: c[:4]):
            if (nkey, skey) in seen:
                continue
            seen.add((nkey, skey))
            try:
                ndata = read_rgb(imagery / n['path'], 'naip', json.loads(n['bands']))
                sdata = read_rgb(imagery / s['path'], 'sentinel', json.loads(s['bands']))
                # Confirm the two actual rasters share a projected center.
                center = lambda d: ((d[2][0]+d[2][2])/2, (d[2][1]+d[2][3])/2)
                if ndata[3] != sdata[3] or not np.allclose(center(ndata), center(sdata), atol=.01, rtol=0):
                    raise ValueError('Sensor rasters have different centers or CRS')
                if ndata[3] != 'EPSG:3310' or not np.allclose(center(ndata), survey_centers[key], atol=.01, rtol=0):
                    raise ValueError('Sensor raster center differs from survey location')
                quality = min(float(ndata[1].mean()), float(sdata[1].mean()))
                if quality == 0:
                    continue
                if best is None or quality > best[0]:
                    best = (quality, key, target, n, s, ndata, sdata)
                if quality == 1:
                    break
            except (OSError, ValueError, rasterio.errors.RasterioError) as error:
                failures.append({'alliance': alliance, 'reason': str(error).replace(str(research_root), '<repository>')})
        if best is None and alliance in overrides:
            raise ValueError(f'Curated imagery pair is unusable: {alliance}')
        if best is None:
            missing.append(alliance)
            continue
        quality, key, target, n, s, ndata, sdata = best
        asset_id = path_key([alliance])
        example = {'hierarchy': list(survey_paths[key]), 'target_date': target, 'minimum_valid_fraction': quality}
        selection = {'survey_id': key[0], 'survey_date': key[1], 'target_date': target, 'tiles': {}}
        for source, record, rendered in [('naip', n, ndata), ('sentinel', s, sdata)]:
            rgb, valid, bounds, crs = rendered
            rgba = np.dstack([rgb, valid.astype('uint8') * 255])
            destination = image_dir / f'{asset_id}-{source}.webp'
            Image.fromarray(rgba).save(destination, 'WEBP', quality=88, method=6)
            example[source] = {'url': f'./data/figure/imagery/{destination.name}',
                               'dates': json.loads(record['acquisition_dates']),
                               'footprint_m': round(bounds[2]-bounds[0], 1),
                               'valid_fraction': float(valid.mean())}
            selection['tiles'][source] = {'tile_key': record['tile_key'], 'sha256': digest(imagery / record['path']), 'preview_sha256': digest(destination)}
        examples[alliance] = example
        private_selections[alliance] = selection
        if (index+1) % 25 == 0:
            print(f'Checked {index+1}/{len(candidates)} alliances', flush=True)
    expected_names = {f'{path_key([name])}-{source}.webp' for name in examples for source in ('naip', 'sentinel')}
    for old_asset in image_dir.glob('*.webp'):
        if re.fullmatch(r'[0-9a-f]{20}-(naip|sentinel)\.webp', old_asset.name) and old_asset.name not in expected_names:
            old_asset.unlink()
    bundle = dict(schema_version=1, ranks=RANKS, survey_count=len(frame), alliance_count=len(candidates),
                  nodes=nodes, map=map_data, examples=examples,
                  coverage={'ready': not missing, 'available': len(examples), 'required': len(candidates), 'missing': missing})
    (output / 'figure.json').write_text(json.dumps(bundle, separators=(',', ':'), ensure_ascii=False)+'\n')
    inputs = {'benchmark': benchmark, 'paper_map': figures/'california.svg',
              'palette': figures/'tables/survey_formation_hierarchy_palette.json', 'imagery_manifest': imagery/'manifest.csv', 'boundary': research_root/'make_figures/california.geojson', 'builder': Path(__file__)}
    if overrides_path.is_file():
        inputs['example_overrides'] = overrides_path
    report = {'schema_version': 1, 'ready': not missing, 'coverage': bundle['coverage'],
              'survey_count': len(frame), 'mapped_surveys': len(map_data['points']), 'excluded_from_map': excluded, 'paper_mapped_surveys': map_data['paper_points'], 'additional_mapped_surveys': map_data['additional_points'], 'map_color_rank': 'alliance', 'maximum_map_position_error': map_data['maximum_position_error'],
              'inputs_sha256': {key: digest(path) for key, path in inputs.items()},
              'settings': {'naip_rgb': ['R','G','B'], 'sentinel_rgb': ['B4','B3','B2'], 'sentinel_stretch': [0,.3],
                           'pair_selection': 'Curated pairs from figure-examples.json take precedence; otherwise maximum minimum RGB valid fraction, ties by survey/date/target/tile keys',
                           'nodata': 'Raster masks, declared nodata, -9999, -32768, nonfinite and negative RGB',
                           'preview_size': [224,224]}, 'candidate_errors': failures,
              'selected_preview_sha256': {name: {source: details['preview_sha256'] for source, details in value['tiles'].items()} for name,value in private_selections.items()}}
    (output / 'verification.json').write_text(json.dumps(report, indent=2)+'\n')
    # Private, reproducible selections stay outside dist (the deployed directory).
    (WEBSITE / 'figure-selections.local.json').write_text(json.dumps(private_selections, indent=2)+'\n')
    print(f'Coverage {len(examples)}/{len(candidates)}; missing: {", ".join(missing) or "none"}', flush=True)
    return 2 if missing else 0


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=WEBSITE/'dist/data/figure', help='Generated asset directory (must be inside website/)')
    parser.add_argument('--research-root', type=Path, default=REPOSITORY.parent/'vegbench_test', help='Research checkout containing reproducability/ and make_figures/; defaults to sibling vegbench_test')
    args = parser.parse_args()
    if not args.output.resolve().is_relative_to(WEBSITE):
        parser.error('--output must remain inside website/')
    try:
        raise SystemExit(build(args.output.resolve(), args.research_root.resolve()))
    except (OSError, ValueError) as error:
        parser.exit(1, f'Figure build failed: {error}\n')
