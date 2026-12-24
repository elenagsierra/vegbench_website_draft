"""Check the committed static site without research data or third-party Python packages.

Run: python3 website/check_site.py
This checks asset integrity; website/check_figure.py separately gates publication.
"""
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit

from check_figure import check as check_figure

DIST = Path(__file__).resolve().parent / 'dist'


def local_asset(reference, relative_to):
    url = urlsplit(reference)
    if url.scheme or url.netloc or not url.path:
        return
    assert not url.path.startswith('/'), f'Root-relative asset breaks repository URLs: {reference}'
    path = (relative_to / unquote(url.path)).resolve()
    assert path.is_relative_to(DIST.resolve()), f'Asset escapes dist: {reference}'
    assert path.is_file(), f'Missing local asset: {reference}'


class Resources(HTMLParser):
    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        for key in ('src', 'href'):
            if attributes.get(key):
                local_asset(attributes[key], DIST)


def check():
    Resources().feed((DIST / 'index.html').read_text())
    for module in DIST.glob('*.mjs'):
        if module.name.startswith('._'):  # macOS AppleDouble metadata
            continue
        source = module.read_text()
        for reference in re.findall(r"(?:from\s*|import\s*)['\"]([^'\"]+)['\"]", source):
            local_asset(reference, module.parent)
        for reference in re.findall(r"new URL\(['\"]([^'\"]+)['\"],\s*import.meta.url\)", source):
            local_asset(reference, module.parent)
    data = json.loads((DIST / 'data/results.json').read_text())
    assert data['schema_version'] == 1 and data['results']
    preview = json.loads((DIST / 'data/results-preview.json').read_text())
    assert preview['schema_version'] == 1 and preview['models'] and preview['nodes']
    assert preview['score_kind'] == data['score_kind'] == 'measured'
    assert preview['paper_snapshot'] == data['paper_snapshot']
    assert data['ranks'] == ['formation_class', 'formation_subclass', 'formation', 'division', 'macrogroup', 'group', 'alliance']
    assert preview['prediction_kind'] == data['paper_snapshot']['prediction_kind'] == 'direct'
    assert all(node['target'] == data['ranks'][node['depth']] for node in preview['nodes'])
    assert all(row['budget'] == 100 and row['seed_count'] == 3 for row in data['results'])
    from hashlib import sha256
    assert preview['hierarchy_sha256'] == sha256((DIST / 'data/figure/figure.json').read_bytes()).hexdigest()
    verification = json.loads((DIST / 'data/results-verification.json').read_text())
    assert verification['status'] == 'validated_predictions'
    assert verification['benchmark_hash_matches_suite']
    assert verification['point_summary_max_absolute_difference'] < 1e-12
    assert (DIST / '.nojekyll').is_file()
    assert check_figure(require_complete=False) == 0
    print('Static HTML, module imports, asset URLs, results, and figure bundles validated.')


if __name__ == '__main__':
    check()
