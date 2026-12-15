"""Focused RGB conversion checks; no benchmark regeneration or network needed."""
import tempfile
from pathlib import Path
import unittest

import numpy as np
import rasterio
from rasterio.transform import from_origin

from build_figure import read_rgb


class PreviewTests(unittest.TestCase):
    def tile(self, values, source, bands, nodata=None):
        with tempfile.TemporaryDirectory(prefix='vegbench-rgb-') as folder:
            path = Path(folder)/'tile.tif'
            with rasterio.open(path, 'w', driver='GTiff', height=224, width=224,
                               count=len(values), dtype=values.dtype, nodata=nodata,
                               crs='EPSG:3310', transform=from_origin(0, 224, 1, 1)) as tile:
                tile.write(values)
            return read_rgb(path, source, bands)

    def test_naip_preserves_byte_rgb_and_masks_declared_nodata(self):
        values = np.full((4,224,224), 50, dtype='int16')
        values[0] = 240
        values[0,0,0] = -32768
        values[1,0,1] = -9999
        rgb, valid, _, crs = self.tile(values, 'naip', ['R','G','B','N'], -32768)
        self.assertEqual(rgb[1,1].tolist(), [240,50,50])
        self.assertEqual(crs, 'EPSG:3310')
        self.assertFalse(valid[0,0])
        self.assertFalse(valid[0,1])
        self.assertTrue(valid[1,1])

    def test_sentinel_uses_named_rgb_and_fixed_reflectance_stretch(self):
        bands = ['B1','B2','B3','B4','B5','B6','B7','B8','B8A','B9','B11','B12']
        values = np.zeros((12,224,224), dtype='float32')
        values[1] = .3
        values[2] = .15
        values[3] = .06
        rgb, valid, _, _ = self.tile(values, 'sentinel', bands)
        self.assertEqual(rgb[10,10].tolist(), [51,128,255])
        self.assertTrue(valid.all())

    def test_sentinel_masks_missing_nonfinite_and_negative_channels(self):
        values = np.full((3,224,224), .1, dtype='float32')
        values[0,0,0] = -9999
        values[1,0,1] = np.nan
        values[2,0,2] = np.inf
        values[0,0,3] = -.1
        _, valid, _, _ = self.tile(values, 'sentinel', ['B4','B3','B2'])
        self.assertFalse(valid[0,:4].any())
        self.assertTrue(valid[1:].all())


if __name__ == '__main__':
    unittest.main()
