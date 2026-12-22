import unittest

import numpy as np
from PIL import Image, ImageColor

from atlas import draw_areas, render_background, street_index, to_pixel


class AtlasTest(unittest.TestCase):
    def test_map_places_north_at_the_top_and_east_at_the_right(self):
        self.assertEqual(to_pixel((-6400, -6400), 4096), (0, 0))
        self.assertEqual(to_pixel((4800, 4800), 4096), (4096, 4096))
        self.assertEqual(to_pixel((-800, -800), 4096), (2048, 2048))

    def test_street_index_merges_spellings_and_uses_the_central_drivable_segment(self):
        roads = [
            {"n": "Avenida del Álamo", "t": "residential", "p": [[-200, 0], [-60, 0], [0, 0]]},
            {"n": "Avenida del Alamo", "t": "residential", "p": [[0, 0], [180, 0], [500, 0]]},
            {"n": "Avenida del Alamo", "t": "service", "p": [[0, 0], [0, 5]]},
            {"n": "Senda de los Pinos", "t": "footway", "p": [[0, 0], [400, 0]]},
            {"n": "Calle del Norte", "t": "residential", "p": [[500, 10], [500, -120]]},
        ]
        self.assertEqual(street_index(roads), [
            ["Avenida del Álamo", 90.0, 0.0, 90.0],
            ["Calle del Norte", 500.0, -55.0, 0.0],
        ])

    def test_atlas_paints_a_forest_ring_without_filling_its_clearing(self):
        image = Image.new("RGB", (56, 56), "#34414a")
        draw_areas(image, [{
            "t": "forest", "p": [[-6000,-6000], [1000,-6000], [1000,1000], [-6000,1000]],
            "h": [[[-4000,-4000], [-2000,-4000], [-2000,-2000], [-4000,-2000]]],
        }])
        self.assertEqual(image.getpixel((4, 4)), ImageColor.getrgb("#415c4c"))
        self.assertEqual(image.getpixel((17, 17)), ImageColor.getrgb("#34414a"))

    def test_shore_field_colors_deep_ocean_beach_and_inland_ground(self):
        shore = np.repeat(np.array([[-280, -280, 55, 55, 600, 600]], dtype=np.float32), 6, axis=0)
        image = render_background(shore, 24)
        self.assertEqual(image.getpixel((0, 0)), ImageColor.getrgb("#124057"))
        self.assertEqual(image.getpixel((11, 11)), ImageColor.getrgb("#a39672"))
        self.assertEqual(image.getpixel((22, 22)), ImageColor.getrgb("#34414a"))


if __name__ == "__main__":
    unittest.main()
