import io
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

from generate import (
    EXTENT,
    ROOT,
    TILE_METRES,
    bounds,
    detail_blocks,
    ortho_url,
    sample_heights,
    write_tiles,
)


class TerrainTests(unittest.TestCase):
    def test_island_view_keeps_the_woodland_green_beside_the_pozuelo_road(self):
        with Image.open(ROOT / "public/terrain/painted.webp") as image:
            left, top, right, bottom = EXTENT
            self.assertEqual(image.width % ((right - left) // TILE_METRES), 0)

            def colour(x, z):
                return image.getpixel((int((x - left) * image.width / (right - left)),
                                       int((z - top) * image.height / (bottom - top))))

            for x, z in [(591, -607), (635, -595), (723, -575)]:
                red, green, blue = colour(x, z)
                self.assertGreater(green - max(red, blue), 18)
            self.assertLess(max(colour(605, -639)), 160)

    def test_map_requests_use_easting_northing_and_north_up_bounds(self):
        self.assertEqual(bounds(*EXTENT), (418600, 4468200, 429800, 4479400))
        self.assertIn("BBOX=418600%2C4468200%2C429800%2C4479400", ortho_url(EXTENT, 4096, 4096))

    def test_height_grid_interpolates_at_the_edges_and_writes_decimetres_north_first(self):
        grid = io.BytesIO(
            b"\r\n--wcs\r\nContent-Type: application/asc\r\n\r\n"
            b"ncols 3\nnrows 3\nxllcorner 95\nyllcorner 190\ncellsize 5\n"
            b"100.2 101.2 102.2\n110.2 111.2 112.2\n120.2 121.2 122.2\n"
            b"\r\n--wcs--\r\n"
        )
        heights = sample_heights(grid, (100, 195, 105, 200), 5)
        self.assertEqual(heights.shape, (2, 2))
        self.assertEqual(heights.dtype.str, "<i2")
        np.testing.assert_array_equal(heights, [[1057, 1067], [1157, 1167]])

    def test_detail_blocks_cover_every_tile_once_within_the_wms_limit(self):
        tiles = []
        sizes = set()
        for left, top, width, height, size in detail_blocks():
            self.assertLessEqual(max(width, height) * size, 4096)
            sizes.add(size)
            tiles.extend((i, j) for j in range(top, top + height) for i in range(left, left + width))
        left, top, right, bottom = (edge // TILE_METRES for edge in EXTENT)
        self.assertCountEqual(tiles, [(i, j) for j in range(top, bottom) for i in range(left, right)])
        self.assertEqual(sizes, {768, 1024, 1600})

    def test_the_historic_quarter_uses_the_native_quarter_metre_imagery(self):
        for x, z in [(1, -1), (2, -1), (1, 0), (2, 0)]:
            pixels, = [size for left, top, w, h, size in detail_blocks()
                       if left <= x < left+w and top <= z < top+h]
            self.assertEqual(pixels, 1600)

    def test_detail_tiles_preserve_north_first_rows_and_negative_indices(self):
        atlas = Image.new("RGB", (64, 64))
        for x, y, color in [(0, 0, "red"), (32, 0, "green"), (0, 32, "blue"), (32, 32, "white")]:
            atlas.paste(color, (x, y, x + 32, y + 32))
        with TemporaryDirectory() as output:
            path = Path(output)
            self.assertEqual(write_tiles(atlas, path, (-2, -1, 2, 2, 32)), ["-2_-1", "-1_-1", "-2_0", "-1_0"])
            with Image.open(path / "-2_0.webp") as tile:
                self.assertEqual(tile.size, (32, 32))
                red, green, blue = tile.getpixel((16, 16))
                self.assertGreater(blue - max(red, green), 200)


if __name__ == "__main__":
    unittest.main()
