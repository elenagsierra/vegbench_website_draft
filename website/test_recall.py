"""Check the bundled Figure 5 without research inputs or third-party packages."""
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent / 'dist/data/recall'


class RecallFigure(unittest.TestCase):
    def test_paper_defaults(self):
        data = json.loads((ROOT / 'recall.json').read_text())
        for key, name, positions in [
            ('a', 'Arthrocnemum subterminale', [[397.99, 638.54]]),
            ('b', 'Adenostoma sparsifolium', [[424.96, 575.13], [416.22, 579.99]]),
        ]:
            row = next(r for r in data[key] if r['name'] == name)
            self.assertEqual([e['point'] for e in row['examples']], positions)
            tiles = [t for e in row['examples'] for t in e['tiles']]
            self.assertEqual(len(tiles), 4)
            for tile in tiles:
                self.assertTrue(tile['paper'])
            if key == 'a':
                self.assertNotIn('dates', tiles[0])
                self.assertNotIn('coverage', tiles[0])
                for tile, month in zip(tiles[1:], ('02', '06', '10')):
                    self.assertEqual(tile['dates'], [f'2018-{month}-14'])
                    self.assertEqual(tile['coverage'], 100)
                    self.assertTrue(tile['imputed'])
                self.assertEqual(row['examples'][0]['hits']['AlphaEarth'], 3)
                self.assertEqual(row['examples'][0]['hits']['CRISP'], 0)
            else:
                first, second = row['examples']
                self.assertEqual([e['hits']['AlphaEarth'] for e in (first, second)], [0, 3])
                self.assertEqual([e['hits']['CRISP'] for e in (first, second)], [3, 0])
                self.assertEqual(second['hits']['ResNet50'], 2)
                self.assertEqual([e['tiles'][1]['correct'] for e in (first, second)], [True, False])

    def test_expert_map_swatches(self):
        data = json.loads((ROOT / 'recall.json').read_text())
        for row in data['b']:
            for site in row['examples']:
                tile = site['tiles'][1]
                self.assertRegex(tile['mappedColor'], r'^#[0-9a-fA-F]{6}$')
                self.assertEqual(tile['correct'], tile['mapped'] == row['name'])
                if tile['correct']:
                    self.assertEqual(tile['mappedColor'], tile['color'])
        by_name = {row['name']: row['examples'] for row in data['b']}
        mixed = by_name['Adenostoma sparsifolium'][1]['tiles'][1]
        self.assertEqual((mixed['mapped'], mixed['mappedColor']), ('Quercus berberidifolia', '#1787f0'))
        self.assertEqual(mixed['color'], '#2ab3f1')
        absent = by_name['Alnus rhombifolia'][0]['tiles'][1]
        self.assertIsNone(absent['color'])
        self.assertEqual(absent['mappedColor'], '#e94024')

    def test_sentinel_visibility(self):
        data = json.loads((ROOT / 'recall.json').read_text())
        scenes = {(row['name'], month): tile for row in data['a']
                  for month, tile in zip(('Feb', 'Jun', 'Oct'), row['examples'][0]['tiles'][1:])}
        self.assertEqual([key for key, t in scenes.items() if t is None], [('Acer negundo', 'Jun')])
        masked = [t for t in scenes.values() if t and t.get('coverage') == 0]
        self.assertEqual(len(masked), 21)
        self.assertTrue(all(t['dates'] for t in masked))
        self.assertEqual(scenes['Acer negundo', 'Feb']['dates'], ['2018-02-14'])
        self.assertTrue(0 < scenes['Acer macrophyllum', 'Feb']['coverage'] < .1)

    def test_bundle(self):
        data = json.loads((ROOT / 'recall.json').read_text())
        width, height = data['size']
        self.assertEqual(data['models'], {
            'global': ['AlphaEarth', 'OlmoEarth v1.3', 'TESSERA'],
            'naip': ['CRISP', 'DINOv3-Sat', 'ResNet50'],
        })
        labels = set(data['models']['global'] + data['models']['naip'])
        files = set()
        for key, counts in [('a', (234, 14322, 234, 1)), ('b', (135, 4294, 179, 0))]:
            rows = data[key]
            self.assertEqual(len(rows), len({r['name'] for r in rows}))
            surveys = examples = missing = 0
            for row in rows:
                self.assertGreaterEqual(len(row['points']), 5)
                surveys += len(row['points'])
                for x, y in row['points']:
                    self.assertTrue(0 <= x <= width and 0 <= y <= height)
                self.assertTrue(0 <= row['formation'] < len(data['formations']))
                self.assertEqual(key == 'a', 'xRange' in row)
                for axis in 'xy':
                    low, high = row.get(axis+'Range', (0, 1))
                    self.assertTrue(0 <= low <= row[axis] + 1e-12 and row[axis] <= high + 1e-12 and high <= 1)
                self.assertIn(len(row['examples']), [1] if key == 'a' else [1, 2])
                if len(row['examples']) == 2:
                    self.assertEqual([e['tiles'][1]['pure'] for e in row['examples']], [True, False])
                for site in row['examples']:
                    examples += 1
                    self.assertEqual(set(site['hits']), labels)
                    for count in site['hits'].values():
                        self.assertIs(type(count), int)
                        self.assertIn(count, range(4))
                    self.assertIn(site['point'], row['points'])
                    self.assertEqual(len(site['tiles']), 4 if key == 'a' else 2)
                    for i, tile in enumerate(site['tiles']):
                        if tile is None:
                            self.assertTrue(key == 'a' and i > 0)
                            missing += 1
                            continue
                        self.assertEqual(tile['meters'], 2240 if key == 'a' and i else 135)
                        self.assertEqual('correct' in tile, key == 'b' and i == 1)
                        path = ROOT / tile['file']
                        with path.open('rb') as f:
                            self.assertEqual(f.read(12)[8:], b'WEBP')
                        files.add(path)
            self.assertEqual((len(rows), surveys, examples, missing), counts)
        self.assertEqual(files, {p for p in ROOT.glob('*.webp') if not p.name.startswith('._')})
