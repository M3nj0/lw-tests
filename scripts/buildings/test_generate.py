import json
from pathlib import Path
import tempfile
import unittest
import zipfile

from generate import convert_archive


def feature(kind, reference, rings, floors=None):
    boundaries = ""
    for index, ring in enumerate(rings):
        tag = "exterior" if index == 0 else "interior"
        coordinates = " ".join(f"{425000 + x} {4473000 - z}" for x, z in [*ring, ring[0]])
        boundaries += f"<gml:{tag}><gml:LinearRing><gml:posList>{coordinates}</gml:posList></gml:LinearRing></gml:{tag}>"
    storeys = "" if floors is None else f"<bu-ext2d:numberOfFloorsAboveGround>{floors}</bu-ext2d:numberOfFloorsAboveGround>"
    return f"""<gml:featureMember><bu-ext2d:{kind} gml:id="ES.SDGC.BU.{reference}">
      <bu-core2d:inspireId><base:Identifier><base:localId>{reference}</base:localId></base:Identifier></bu-core2d:inspireId>
      <bu-ext2d:geometry><gml:Surface srsName="urn:ogc:def:crs:EPSG::25830"><gml:patches>
        <gml:PolygonPatch>{boundaries}</gml:PolygonPatch>
      </gml:patches></gml:Surface></bu-ext2d:geometry>
      {storeys}</bu-ext2d:{kind}></gml:featureMember>"""


def collection(*features):
    return f"""<gml:FeatureCollection xmlns:gml="http://www.opengis.net/gml/3.2"
      xmlns:bu-ext2d="http://inspire.jrc.ec.europa.eu/schemas/bu-ext2d/2.0"
      xmlns:bu-core2d="http://inspire.jrc.ec.europa.eu/schemas/bu-core2d/2.0"
      xmlns:base="urn:x-inspire:specification:gmlas:BaseTypes:3.2">{"".join(features)}</gml:FeatureCollection>"""


def rectangle(x, z, width, depth):
    return [(x, z), (x + width, z), (x + width, z + depth), (x, z + depth)]


class BuildingTiles(unittest.TestCase):
    def test_building_keeps_its_parts_hole_and_storeys_in_one_center_tile(self):
        outer = rectangle(390, -10, 40, 10)
        hole = rectangle(392, -8, 3, 5)
        with tempfile.TemporaryDirectory() as workdir:
            path = Path(workdir)
            with zipfile.ZipFile(path / "input.zip", "w") as archive:
                archive.writestr("test.building.gml", collection(feature("Building", "ref", [outer, hole])))
                archive.writestr("test.buildingpart.gml", collection(
                    feature("BuildingPart", "ref_part1", [rectangle(390, -10, 20, 10), hole], 2),
                    feature("BuildingPart", "ref_part2", [rectangle(410, -10, 10, 10)], 2),
                    feature("BuildingPart", "ref_part3", [rectangle(420, -10, 10, 10)], 4),
                    feature("BuildingPart", "ref_part4", [rectangle(435, -10, 10, 10)], 0),
                ))
            convert_archive(path / "input.zip", path / "tiles")
            self.assertEqual(json.loads((path / "tiles/index.json").read_text()), ["1_-1"])
            [building] = json.loads((path / "tiles/1_-1.json").read_text())
            self.assertEqual(building["id"], "ref")
            first, second = building["parts"]
            self.assertEqual([first["floors"], second["floors"]], [2, 4])
            self.assertEqual(len(first["rings"]), 2)
            self.assertEqual(min(x for x, _ in first["rings"][0]), 390)
            self.assertEqual(max(x for x, _ in first["rings"][0]), 420)
            self.assertEqual(min(z for _, z in first["rings"][0]), -10)



class RingMerge(unittest.TestCase):
    def test_ring_buildings_are_merged_into_their_center_tiles(self):
        with tempfile.TemporaryDirectory() as workdir:
            path = Path(workdir)
            with zipfile.ZipFile(path / "input.zip", "w") as archive:
                archive.writestr("test.building.gml", collection(feature("Building", "catastro1", [rectangle(90, 90, 20, 20)])))
                archive.writestr("test.buildingpart.gml", collection(
                    feature("BuildingPart", "catastro1_part1", [rectangle(90, 90, 20, 20)], 2),
                ))
            ring = path / "ring-buildings.json"
            ring.write_text(json.dumps([{
                "id": "osm99", "center": [715, 315],
                "parts": [{"floors": 3, "rings": [[[700, 300], [730, 300], [730, 330], [700, 330]]]}],
            }]))
            convert_archive(path / "input.zip", path / "tiles", ring_path=ring)
            self.assertEqual(json.loads((path / "tiles/index.json").read_text()), ["0_0", "1_0"])
            self.assertEqual({b["id"] for b in json.loads((path / "tiles/1_0.json").read_text())}, {"osm99"})
            self.assertEqual({b["id"] for b in json.loads((path / "tiles/0_0.json").read_text())}, {"catastro1"})


class GardenPlots(unittest.TestCase):
    def test_only_the_low_rise_residential_building_gets_a_setback_perimeter(self):
        from generate import garden_plot
        from shapely.geometry import Polygon
        parcel = Polygon(rectangle(-80, -20, 40, 35))
        house = Polygon(rectangle(-66, -8, 14, 14))
        outline = garden_plot(parcel, house, 2, "1_residential")
        self.assertTrue(parcel.contains(Polygon(outline)))
        self.assertGreater(Polygon(outline).area, parcel.area * .93)
        self.assertIsNone(garden_plot(parcel, house, 4, "1_residential"))
        self.assertIsNone(garden_plot(parcel, house, 2, "3_industrial"))
        self.assertIsNone(garden_plot(parcel, parcel, 2, "1_residential"))


if __name__ == "__main__":
    unittest.main()
