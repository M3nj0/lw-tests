import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

from generate_trees import planting_mask, canopy_peaks, inside_boundary, write_tree_tiles


class TreeTilesTests(unittest.TestCase):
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
