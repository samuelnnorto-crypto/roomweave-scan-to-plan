"""Public, deterministic processing API for a single, level, metric mesh."""
from pathlib import Path
from shapely.geometry import Polygon
import numpy as np
from .mesh import load_mesh,surface,orient
from .draft import voids,boundary
from .fit import face_clouds,square

def reconstruct(path,*,data=None,up="auto",yaw=None,scale=1.,thickness=.2,
                resolution=.035,gap=1.22,budget=345000):
    if not .08<=thickness<=.60 or not .025<=resolution<=.06 or not .35<=gap<=2.:
        raise ValueError("Check exterior thickness, grid spacing and maximum break.")
    if not 50000<=budget<=1000000:raise ValueError("Sample budget must be 50000 to 1000000.")
    rng=np.random.default_rng(229)
    v,f=load_mesh(path,data=data,scale=scale)
    p,n=surface(v,f,rng,budget=budget)
    p,n,pose=orient(p,n,up,yaw)
    height=pose['height_m']
    if not 1.65<=height<=8:raise ValueError("Unexpected level height. Check up axis and scale.")
    # A high slice rejects tall cabinetry. Recover enclosed areas missing high
    # returns using a second, multi-height pass, without duplicating the rooms.
    patches,origin,_=voids(p,n,height,resolution,gap,upper=True)
    fallback,_,_=voids(p,n,height,resolution,gap,upper=False)
    # If the high slice joins across an open transom or a missing lintel,
    # prefer several complete lower enclosures over one combined region.
    def separated(region):
        sub=[m for m in fallback if (region&m).sum()>.58*m.sum()]
        return len(sub)>=2 and sum(m.sum() for m in sub)>.68*region.sum()
    patches=[m for m in patches if not separated(m)]
    for region in fallback:
        if all(np.sum(m&region)<.20*min(m.sum(),region.sum()) for m in patches):
            patches.append(region)
    if not patches:raise ValueError("No closed room. Check up axis or adjust the maximum break.")
    polys=[boundary(mask,origin,resolution) for mask in patches]
    rooms,shift=square(polys,face_clouds(p,n,height),resolution)
    pose['origin_xy_m']=np.round(shift,5).tolist()
    p[:,:2]-=shift
    pose['source_to_m']=scale
    doc=dict(schema="roomweave/1",units='m',file=Path(path).name,pose=pose,
             settings=dict(exterior_m=thickness,gap_m=gap,grid_m=resolution),
             counts=dict(vertices=len(v),triangles=len(f),samples=len(p)),
             rooms=rooms,area_m2=round(sum(Polygon(r["points"]).area for r in rooms),3))
    return doc,p

