"""Optional provenance utility. Give it the four original Zenodo files locally.

For the included data this step is unnecessary. It is independent of reconstruction.
Requires trimesh, ifcopenshell and the core dependencies. All outputs are derivatives
of the cited CC BY 4.0 source. Keep ATTRIBUTION.md when sharing them.
"""
from pathlib import Path
import os,argparse,zipfile,json,hashlib
import numpy as np
import trimesh
import ifcopenshell as ifc
from ifcopenshell import geom
from shapely.geometry import Polygon
from shapely.ops import unary_union
from roomweave.mesh import load_mesh

DIGEST={
 'apartmentC_HL2_scans.zip':'dd31fb405dd0ca65696dbf0386a71305cb4ce0f07987b7279a8dbfe3d18bc0fe',
 'apartmentD_HL2_scans.zip':'04ecd09a1155bcc3769b1fc82c52a44958e97bff2a7e92167aeaa9cc1bb4a86b',
 'apartmentC_HL2_reference.ifc':'f0caba7acfd2d1bd85b1613f3958b27671b7c474e2043d6186cd28740930f18d',
 'apartmentD_HL2_reference.ifc':'f175e3b870bf6ef1679178d4574ad9b992fc2b33f7bbfc844cb67c421c40af56'}
def prepare(folder,target):
    for name,expected in DIGEST.items():
        if hashlib.sha256((folder/name).read_bytes()).hexdigest()!=expected:
            raise ValueError(f"Unexpected input {name}. Use the specified public dataset release.")
    (target/'examples').mkdir(exist_ok=True,parents=True)
    (target/'references').mkdir(exist_ok=True,parents=True)
    for code in 'CD':
        base='apartment'+code
        meshes=[]
        with zipfile.ZipFile(folder/(base+'_HL2_scans.zip')) as z:
            for name in z.namelist():
                if not name.lower().endswith('.obj'):continue
                v,f=load_mesh(name,z.read(name))
                meshes.append(trimesh.Trimesh(v,f,process=False))
        trimesh.util.concatenate(meshes).export(target/'examples'/(base+'.ply'))
        model=ifc.open(str(folder/(base+'_HL2_reference.ifc')))
        opts=geom.settings();opts.set(opts.USE_WORLD_COORDS,True)
        ref={}
        for space in model.by_type('IfcSpace'):
            shape=geom.create_shape(opts,space)
            v=np.asarray(shape.geometry.verts).reshape(-1,3)
            f=np.asarray(shape.geometry.faces).reshape(-1,3)
            pieces=[Polygon(p) for p in v[f,:2]]
            footprint=unary_union([p for p in pieces if p.area>1e-7])
            if footprint.geom_type!='Polygon':footprint=footprint.buffer(.00001)
            if footprint.geom_type!='Polygon':footprint=max(footprint.geoms,key=lambda g:g.area)
            ref[space.LongName]=np.array(footprint.simplify(.005).exterior.coords)[:-1].tolist()
        (target/'references'/(base+'-reference.json')).write_text(json.dumps(ref,indent=2),encoding='utf8')
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('originals',type=Path)
    p.add_argument('--out',type=Path,default=Path('derived'))
    args=p.parse_args()
    prepare(args.originals,args.out)

