import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

from generate_trees import planting_mask, canopy_peaks, inside_boundary, visible_canopy, write_tree_tiles


class TreeTilesTests(unittest.TestCase):
    def test_upper_palace_garden_is_clear_from_the_facade_to_the_retaining_wall(self):
        with TemporaryDirectory() as output:
            root = Path(output)
            for name in ['buildings', 'geo']:
                (root / name).mkdir()
                (root / name / 'index.json').write_text('[]')
            # Facade, both parterres, retaining wall, neighbouring grove and lower garden.
            xs = np.array([818.9, 828.9, 896.4, 883.9, 874, 947])
            zs = np.array([-276.5, -246.5, -259, -239, -341, -209])
            self.assertEqual(list(planting_mask(root, xs, zs)), [False]*4 + [True, True])

    def test_only_candidates_inside_the_municipal_outline_can_be_selected(self):
        boundary = [(-1, -1), (6, -1), (6, 6), (-1, 6)]
        mask = inside_boundary(np.array([0, 5, 10]), np.array([0, 5, 10]), boundary)
        np.testing.assert_array_equal(mask, [[True, True, False], [True, True, False], [False] * 3])

    def test_local_canopy_peaks_meet_the_height_and_spacing_thresholds(self):
        canopy = np.zeros((7, 10), dtype=np.float32)
        canopy[1, 1:3] = [8, 8]
        canopy[1, 3] = 7
        canopy[1, 7:9] = [3.3, 3.2]
        canopy[5, 5] = 4
        allowed = np.ones(canopy.shape, dtype=bool)
        allowed[5, 5] = False
        rows, columns = canopy_peaks(canopy, allowed, 2.5)
        self.assertEqual(list(zip(rows, columns)), [(1, 1), (1, 7)])

    def test_planting_avoids_rooftops_and_roadways_but_allows_the_courtyard(self):
        with TemporaryDirectory() as output:
            root = Path(output)
            for name in ['buildings', 'geo']:
                (root / name).mkdir()
                (root / name / 'index.json').write_text('["0_0"]')
            parcel = [[10,10],[40,10],[40,40],[10,40]]
            yard = [[20,20],[30,20],[30,30],[20,30]]
            (root / 'buildings/0_0.json').write_text(json.dumps([{'parts':[{'rings':[parcel,yard]}]}]))
            (root / 'geo/0_0.json').write_text(json.dumps({'roads':[{'p':[[0,5],[60,5]],'w':6}]}))
            allowed = planting_mask(root, np.array([4,15,25,48]), np.array([5,15,25,14]))
            self.assertEqual(list(allowed),[False,False,True,True])

    def test_trunks_avoid_paths_tracks_paving_sports_and_water_but_allow_islands(self):
        with TemporaryDirectory() as output:
            root = Path(output)
            for name in ['buildings', 'geo']:
                (root / name).mkdir()
            (root / 'buildings/index.json').write_text('[]')
            (root / 'geo/index.json').write_text('["0_0"]')
            def square(x):
                return [[x,0],[x+10,0],[x+10,10],[x,10]]
            areas = [{'t': kind, 'p': square(i*20)} for i, kind in enumerate(
                ['pool', 'sports', 'paved', 'parking', 'water', 'forest'])]
            areas[4]['h'] = [[[82,2],[88,2],[88,8],[82,8]]]
            geo = {'areas': areas, 'roads': [{'p': [[120,0],[120,20]], 'w': 1.4}],
                   'rails': [[[140,0],[140,20]]]}
            (root / 'geo/0_0.json').write_text(json.dumps(geo))
            xs = np.array([5,25,45,65,80,85,105,120,140])
            allowed = planting_mask(root, xs, np.full_like(xs,5))
            self.assertEqual(list(allowed), [False]*5 + [True,True,False,False])

    def test_canopy_needs_a_patch_of_foliage_in_the_newer_aerial_image(self):
        image = np.full((800,800,3), [182,169,135], dtype=np.uint8)
        image[:10,:10] = [62,83,56]
        image[399:401,399:401] = [62,83,56]
        image[790:,790:] = [47,142,163]
        with TemporaryDirectory() as output:
            path = Path(output)
            Image.fromarray(image).save(path / '-1_1.webp', lossless=True)
            mask = visible_canopy(path, np.array([-.1,-399.9,-200,-350]), np.array([799.9,400.1,600,450]))
            self.assertEqual(list(mask), [False,True,False,False])

    def test_paths_have_round_ends_and_trunks_clear_facades_across_tile_seams(self):
        with TemporaryDirectory() as output:
            root = Path(output)
            for name in ['buildings', 'geo']:
                (root / name).mkdir()
                (root / name / 'index.json').write_text('["0_0"]')
            facade = [[380,5],[399.9,5],[399.9,15],[380,15]]
            (root / 'buildings/0_0.json').write_text(json.dumps([{'parts':[{'rings':[facade]}]}]))
            (root / 'geo/0_0.json').write_text(json.dumps({'roads':[{'p':[[380,25],[400,25]],'w':6}]}))
            allowed = planting_mask(root, np.array([400.1,402,402,406]), np.array([10,10,25,25]))
            self.assertEqual(list(allowed), [False,True,False,True])

    def test_tree_records_use_local_decimetres_and_signed_tile_indices(self):
        with TemporaryDirectory() as output:
            path = Path(output)
            write_tree_tiles(path, np.array([-398.75, 401.25]), np.array([1.25, -398.75]), np.array([6.7, 9.3]))
            self.assertCountEqual(json.loads((path / "index.json").read_text()), ["-1_0", "1_-1"])
            for name, height in [("-1_0", 67), ("1_-1", 93)]:
                values = np.fromfile(path / f"{name}.bin", dtype="<i2")
                np.testing.assert_array_equal(values, [12, 12, height])


if __name__ == "__main__":
    unittest.main()
