"""Validate bundled figure assets, then enforce complete coverage for publication.

Run: python3 website/check_figure.py
Exit 0: ready, 1: inconsistent/corrupt assets, 2: incomplete imagery coverage.
Uses only Python's standard library; source imagery is not required.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import xml.etree.ElementTree as ET


def check(require_complete=True):
    dist = Path(__file__).resolve().parent / 'dist'
    folder = dist / 'data/figure'
    data = json.loads((folder / 'figure.json').read_text())
    report = json.loads((folder / 'verification.json').read_text())
    assert data['schema_version'] == report['schema_version'] == 1
    assert data['coverage'] == report['coverage']
    assert data['coverage']['available'] == len(data['examples'])
    assert len(data['map']['points']) == report['mapped_surveys']
    assert data['survey_count'] == report['survey_count']
    assert report['mapped_surveys'] + report['excluded_from_map'] == data['survey_count']
    assert report['map_color_rank'] == data['map']['color_rank'] == 'alliance'
    assert report['paper_mapped_surveys'] + report['additional_mapped_surveys'] == report['mapped_surveys']
    assert data['map']['paper_points'] == report['paper_mapped_surveys']
    assert data['map']['additional_points'] == report['additional_mapped_surveys']
    assert data['map']['maximum_position_error'] == report['maximum_map_position_error'] < .002
    nodes = {node['id']: node for node in data['nodes']}
    assert len(nodes) == len(data['nodes'])
    leaves = {node['id'] for node in data['nodes'] if node['depth'] == 6}
    alliances = {nodes[node]['name'] for node in leaves}
    assert len(alliances) == data['alliance_count'] == data['coverage']['required']
    assert all(point[2] in leaves for point in data['map']['points'])
    assert sorted(alliances-data['examples'].keys()) == sorted(data['coverage']['missing'])
    assert report['ready'] == data['coverage']['ready'] == (not data['coverage']['missing'])
    assert len(data['ranks']) == 7
    for depth in range(7):
        assert sum(node['count'] for node in data['nodes'] if node['depth'] == depth) == data['survey_count']
    expected_assets = set()
    for alliance, example in data['examples'].items():
        assert len(example['hierarchy']) == 7 and example['hierarchy'][-1] == alliance
        for source in ('naip', 'sentinel'):
            metadata = example[source]
            assert 0 < metadata['valid_fraction'] <= 1
            assert metadata['dates'] and metadata['footprint_m'] > 0
            asset = (dist / metadata['url']).resolve()
            assert asset.is_relative_to(folder.resolve())
            raw = asset.read_bytes()
            assert raw[:4] == b'RIFF' and raw[8:12] == b'WEBP'
            assert hashlib.sha256(raw).hexdigest() == report['selected_preview_sha256'][alliance][source]
            expected_assets.add(asset)
    assert {path.resolve() for path in (folder/'imagery').glob('*.webp')} == expected_assets, 'Unexpected or obsolete preview assets'
    ET.parse(folder / 'california.svg')
    print(f'Figure assets validated: {data["survey_count"]:,} surveys, {report["mapped_surveys"]:,} map points, {len(expected_assets)} previews.')
    if not report['ready']:
        print('PUBLICATION BLOCKED: missing usable NAIP/Sentinel pair(s): '+', '.join(data['coverage']['missing']))
        return 2 if require_complete else 0
    print('Complete paired imagery coverage: ready for publication.')
    return 0


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets-only', action='store_true', help='Validate assets without claiming publication readiness; deployment must use the default strict check')
    args = parser.parse_args()
    try:
        raise SystemExit(check(require_complete=not args.assets_only))
    except (OSError, ValueError, KeyError, AssertionError, ET.ParseError) as error:
        print(f'Figure validation failed: {error}', file=sys.stderr)
        raise SystemExit(1)
