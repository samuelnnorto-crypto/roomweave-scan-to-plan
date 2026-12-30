"""Rebuild five automatic drafts and the offline page from the included meshes."""
from pathlib import Path
from roomweave import reconstruct
from roomweave.files import export_bundle
from build_web import build
import argparse
from unpack_phone import read_phone

HERE=Path(__file__).resolve().parent
CASES=[
    ('textured_output.obj','heritage','Heritage rooms','iPhone 13 Pro  /  Public scan','Historic interior','历史建筑双室','real'),
    ('courtyard.ply','courtyard','Courtyard flat','Synthetic  /  PLY','Courtyard flat','庭院公寓','test'),
    ('gallery.obj','gallery','Gallery flat','Synthetic  /  OBJ','Gallery flat','长廊公寓','test'),
    ('apartmentC.ply','apartment-c','Apartment C study','HoloLens 2  /  7 reference rooms','Apartment C','公寓 C','study'),
    ('apartmentD.ply','apartment-d','Apartment D study','HoloLens 2  /  11 reference rooms','Apartment D','公寓 D','study')]
def main(root):
    root.mkdir(exist_ok=True,parents=True)
    for filename,stem,title,kind,name,zh,source in CASES:
        raw = read_phone() if source == 'real' else None
        doc,points=reconstruct(HERE/'examples'/filename, data=raw)
        doc.update(key=stem,title=name,zh=zh,source=source)
        if source=='real':
            doc.update(credit="D. Hagmann (2022), ARDIG, Zenodo 6665294, CC BY 4.0. Sampled, aligned and traced by Roomweave.",doi="https://doi.org/10.5281/zenodo.6665294")
        if source=='study':
            doc.update(credit="A. Fernández Copóns, J. C. Navares Vázquez, P. Arias & J. Balado Frias (2026). Zenodo 24345251, CC BY 4.0. Room meshes combined and retraced.",doi="https://doi.org/10.5281/zenodo.24345251",reference_count=7 if stem.endswith("c") else 11)
        result=export_bundle(doc,points,root/'plans'/stem,stem,title,kind)
        print(stem,len(result['rooms']),'rooms',len(result['walls']),'wall outlines',doc['area_m2'],'m2')
    build(root)
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=Path('demo'))
    main(parser.parse_args().out)

