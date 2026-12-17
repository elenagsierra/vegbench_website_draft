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
        source = module.read_text()
        for reference in re.findall(r"(?:from\s*|import\s*)['\"]([^'\"]+)['\"]", source):
            local_asset(reference, module.parent)
        for reference in re.findall(r"new URL\(['\"]([^'\"]+)['\"],\s*import.meta.url\)", source):
            local_asset(reference, module.parent)
    data = json.loads((DIST / 'data/benchmark.json').read_text())
    assert data['schema_version'] == 1 and data['results']
    preview = json.loads((DIST / 'data/results-preview.json').read_text())
    assert preview['schema_version'] == 1 and preview['models'] and preview['nodes']
    assert preview['score_kind'] == 'illustrative', 'This bundle is a design preview, not measured results'
    assert (DIST / '.nojekyll').is_file()
    assert check_figure(require_complete=False) == 0
    print('Static HTML, module imports, asset URLs, results, and figure bundles validated.')


if __name__ == '__main__':
    check()
