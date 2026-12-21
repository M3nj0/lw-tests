import json
import subprocess
import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from tempfile import TemporaryDirectory

from pyproj import Transformer


def write_source(output):
    project = Transformer.from_crs(25830, 4326, always_xy=True)
    source = ET.Element("osm", version="0.6")
    ways = []

    def node(x, z, tags=None):
        identifier = str(len(source) + 1)
        lon, lat = project.transform(x + 425000, 4473000 - z)
        element = ET.SubElement(source, "node", id=identifier, lon=str(lon), lat=str(lat))
        for key, value in (tags or {}).items():
            ET.SubElement(element, "tag", k=key, v=value)
        return identifier

    def way(points, tags=None, closed=False):
        references = [node(x, z) for x, z in points]
        if closed:
            references.append(references[0])
        identifier = str(len(ways) + 1)
        element = ET.Element("way", id=identifier)
        for reference in references:
            ET.SubElement(element, "nd", ref=reference)
        for key, value in (tags or {}).items():
            ET.SubElement(element, "tag", k=key, v=value)
        ways.append(element)
        return identifier

    municipal_ring = way([(-200, -200), (600, -200), (600, 600), (-200, 600)], closed=True)
    forest_ring = way([(-350, -350), (650, -350), (650, 650), (-350, 650)], {"natural": "wood"}, closed=True)
    forest_hole = way([(50, 50), (150, 50), (150, 150), (50, 150)], closed=True)
    way([(-300, 200), (700, 200)], {"highway": "residential", "width": "7.5 m", "name": "Calle del Álamos"})
    way([(390, 320), (410, 320), (410, 340), (390, 340)], {"leisure": "swimming_pool"}, closed=True)
    way([(500, -250), (500, 550)], {"waterway": "stream"})
    way([(350, 50), (375, 50), (375, 75), (350, 75)], {"highway": "pedestrian", "area": "yes"}, closed=True)
    way(
        [(500, -100), (700, -100), (700, 500), (610, 500), (600, 400), (600, 300),
         (625, 250), (625, 100), (500, 100)],
        {"leisure": "park"},
        closed=True,
    )
    node(120, 200, {"highway": "crossing", "crossing": "marked"})
    node(130, 200, {"highway": "crossing", "crossing": "unmarked"})
    way([(50, 180), (450, 180)], {"railway": "light_rail"})
    way([(50, 190), (450, 190)], {"railway": "light_rail", "tunnel": "yes"})
    node(100, 300, {"natural": "tree"})
    node(625, 300, {"natural": "tree"})
    source.extend(ways)

    def relation(identifier, members, tags):
        element = ET.SubElement(source, "relation", id=identifier)
        for reference, role in members:
            ET.SubElement(element, "member", type="way", ref=reference, role=role)
        for key, value in tags.items():
            ET.SubElement(element, "tag", k=key, v=value)

    relation("1", [(forest_ring, "outer"), (forest_hole, "inner")], {"type": "multipolygon", "natural": "wood"})
    relation("345607", [(municipal_ring, "outer")], {"type": "boundary", "boundary": "administrative"})
    ET.ElementTree(source).write(output, encoding="utf-8")


class GenerateTest(unittest.TestCase):
    def setUp(self):
        working = TemporaryDirectory()
        self.addCleanup(working.cleanup)
        source = Path(working.name) / "fixture.osm"
        self.output = Path(working.name) / "geo"
        write_source(source)
        subprocess.run(
            [sys.executable, Path(__file__).with_name("generate.py"), source, "--output", self.output],
            check=True,
            stdout=subprocess.DEVNULL,
        )

    def read(self, tile):
        return json.loads((self.output / f"{tile}.json").read_text())

    def test_marked_crossings_and_surface_rails_use_their_own_layers(self):
        self.assertEqual(self.read("0_0")["crossings"], [[120,200]])
        self.assertEqual(self.read("0_0")["rails"], [[[50,180],[400,180]]])
        self.assertEqual(self.read("1_0")["rails"], [[[400,180],[450,180]]])

    def test_extract_clips_roads_to_the_municipality_and_tile_edges(self):
        tile_ids = self.read("index")
        self.assertEqual(len(tile_ids), 9)
        self.assertEqual({value for value in tile_ids if value.endswith("_0")}, {"-1_0", "0_0", "1_0"})
        boundary = self.read("boundary")
        self.assertEqual(boundary[0], boundary[-1])
        self.assertEqual(min(point[0] for point in boundary), -200)
        roads = [self.read(tile)["roads"][0] for tile in ("-1_0", "0_0", "1_0")]
        self.assertEqual([road["p"] for road in roads], [
            [[-200, 200], [0, 200]], [[0, 200], [400, 200]], [[400, 200], [600, 200]],
        ])
        self.assertTrue(all(road["w"] == 7.5 and road["n"] == "Calle del Álamos" for road in roads))
        self.assertTrue(all(road["t"] == "residential" for road in roads))

    def test_extract_preserves_forest_holes_and_splits_pools_at_tile_edges(self):
        center = self.read("0_0")
        forests = [area for area in center["areas"] if area["t"] == "forest"]
        self.assertEqual(len(forests), 1)
        forest = forests[0]
        self.assertEqual({tuple(point) for point in forest["p"]}, {(0, 0), (0, 400), (400, 400), (400, 0)})
        self.assertEqual({tuple(point) for point in forest["h"][0]}, {(50, 50), (50, 150), (150, 150), (150, 50)})
        east = self.read("1_0")
        west_pool = next(area for area in center["areas"] if area["t"] == "pool")
        east_pool = next(area for area in east["areas"] if area["t"] == "pool")
        self.assertEqual(max(point[0] for point in west_pool["p"]), 400)
        self.assertEqual(min(point[0] for point in east_pool["p"]), 400)
        self.assertTrue(any(area["t"] == "water" for area in east["areas"]))
        self.assertTrue(any(area["t"] == "paved" for area in center["areas"]))
        self.assertEqual(center["trees"], [[100, 300]])
        self.assertEqual(east.get("trees", []), [])

    def test_extract_keeps_park_area_where_a_second_edge_only_touches_the_municipality(self):
        east = self.read("1_0")
        park = next(area for area in east["areas"] if area["t"] == "park")
        self.assertEqual({tuple(point) for point in park["p"]}, {(500, 0), (600, 0), (600, 100), (500, 100)})
        self.assertFalse(any(area["t"] == "park" for area in self.read("1_1")["areas"]))


if __name__ == "__main__":
    unittest.main()
