"""Offline geometry and file interoperability checks."""
from pathlib import Path
import json,tempfile,unittest
import numpy as np
from PIL import Image
import ezdxf
from shapely.geometry import Polygon,box
from shapely.ops import unary_union
from roomweave import reconstruct
from roomweave.mesh import load_mesh
from roomweave.material import rectangles,wall_boxes
from roomweave.files import export_bundle
from verify import controlled

BASE=Path(__file__).resolve().parents[1]

class MeshTests(unittest.TestCase):
    def test_axes_noise_and_incremental_pose(self):
        for name,fmt,axis,num in [('courtyard','ply','z',3),('gallery','obj','y',4)]:
            with self.subTest(name=name):
                doc,_=reconstruct(BASE/'examples'/(name+'.'+fmt))
                ref=json.loads((BASE/'examples'/(name+'.reference.json')).read_text())
                score=controlled(doc,ref)
                self.assertEqual(doc['pose']['up'],axis)
                self.assertEqual(score['matched'],num)
                self.assertEqual(score['detected'],num)
                self.assertEqual(score['reference_perimeter_within_50mm'],1.0)
                self.assertLess(score['worst_bidirectional_mm'],20.0)
                self.assertTrue(all(Polygon(r['points']).exterior.is_ccw for r in doc['rooms']))

    def test_closed_dxf_and_reopenable_project(self):
        for sample in ('courtyard.ply','gallery.obj'):
            with tempfile.TemporaryDirectory() as td:
                doc,points=reconstruct(BASE/'examples'/sample)
                project=export_bundle(doc,points,td,'sample')
                cad=ezdxf.readfile(Path(td)/'sample.dxf')
                self.assertEqual(cad.units,6)
                elements=list(cad.modelspace().query('LWPOLYLINE'))
                self.assertTrue(all(e.closed for e in elements))
                self.assertEqual(set(e.dxf.layer for e in elements),{'walls','rooms'})
                polys=[Polygon(list(e.get_points('xy'))) for e in elements]
                for poly in polys:self.assertTrue(poly.is_valid and poly.area>0)
                self.assertAlmostEqual(sum(p.area for p in polys),unary_union(polys).area,places=6)
                target=[Polygon(r) for r in project['walls']]+[Polygon(r['points']) for r in doc['rooms']]
                self.assertEqual(len(polys),len(target))
                for a,b in zip(polys,target):self.assertTrue(a.equals_exact(b,1e-6))
                audit=cad.audit();self.assertFalse(audit.errors or audit.fixes)
                for name in ('sample.json','sample.roomweave.json'):
                    loaded=json.loads((Path(td)/name).read_text(encoding='utf8'))
                    self.assertEqual(loaded['rooms'],doc['rooms'])
                    if name.endswith('roomweave.json'):
                        self.assertEqual(len(loaded['cloud']['xyz_i16le']),8*loaded['cloud']['count'])
                with Image.open(Path(td)/'sample.png') as im:
                    self.assertEqual(im.size,(2100,1440));im.verify()

    def test_exterior_setting_changes_only_outer_envelope(self):
        rooms=[dict(points=[[0,0],[3,0],[3,2],[0,2]]),dict(points=[[3.14,0],[6,0],[6,2],[3.14,2]])]
        for thick in (.08,.18,.3):
            poly=unary_union([box(*w) for w in wall_boxes(rooms,thick)])
            self.assertEqual(len(poly.interiors),2)
            self.assertAlmostEqual(poly.area,(6+thick*2)*(2+thick*2)-5.86*2,places=5)

    def test_file_validation(self):
        with self.assertRaises(ValueError):load_mesh("unit.stl",b"mesh")
        with self.assertRaises(ValueError):load_mesh("bad.obj",b'v 1 1 1\n'*8+b'f 1 2 10\n'*8)
        with self.assertRaises(ValueError):load_mesh("empty.ply",b'ply\nformat ascii 1.0\nelement vertex 10\nend_header\n')
        with self.assertRaises(ValueError):load_mesh("ext.obj",b'v nan 1 1\n'*9+b'f 1 2 3\n'*9)
        with self.assertRaises(ValueError):reconstruct("bad.obj",gap=90)
        with self.assertRaises(ValueError):wall_boxes([dict(points=[[0,0],[2,0],[2,2],[0,2]])]*2)

    def test_large_and_small_units(self):
        """Convert to millimetres in-memory and return to the original units."""
        raw=(BASE/'examples'/'gallery.obj').read_bytes()
        lines=[]
        for line in raw.splitlines():
            if line.startswith(b'v '):
                line=('v '+' '.join(str(1000*float(k)) for k in line.split()[1:])).encode()
            lines.append(line)
        a,_=reconstruct("room.obj",data=raw)
        b,_=reconstruct("room.obj",data=b'\n'.join(lines),scale=.001)
        self.assertEqual(a['area_m2'],b['area_m2'])
        self.assertEqual(a['rooms'],b['rooms'])

if __name__=='__main__':unittest.main()

