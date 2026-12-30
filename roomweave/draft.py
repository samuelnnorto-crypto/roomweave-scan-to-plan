"""Metric, single-storey Manhattan room reconstruction."""
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import box,Polygon
from shapely.ops import unary_union
from shapely.geometry.polygon import orient as ccw
from .mesh import load_mesh,surface,orient,rotation

def cell(metres,resolution):
    return max(1,int(round(metres/resolution)))

def voids(p,n,height,resolution=.035,gap=1.22,upper=True):
    """Vote by height band and direction, bridge small breaks, trace free interiors.

    Arrays follow standard image order [row y, column x]. A hit needs support in
    several different height bands, so one horizontal shelf has little influence.
    """
    s=resolution
    pad=gap+1.
    origin=np.floor(p[:,:2].min(0)/s)*s-pad
    shape=np.ceil((p[:,:2].max(0)-origin+pad)/s).astype(int)[::-1]+1
    if np.prod(shape)>4_000_000: raise ValueError("Too many cells. Crop a single floor.")
    d=np.floor((p[:,:2]-origin)/s).astype(int)
    x,y=d.T
    z=p[:,2]
    bot=.32; top=height-.23
    sel=(z>bot)&(z<top)&(abs(n[:,2])<.42)
    band=np.floor(9*(z-bot)/(top-bot)).astype(int).clip(0,8)
    full=np.zeros(shape,bool)
    for axis in (0,1):
        hit=np.zeros((9,*shape),bool)
        valid=sel&(abs(n[:,axis])>.77)
        hit[band[valid],y[valid],x[valid]]=True
        support=ndi.maximum_filter(hit,size=(1,3,3)).sum(0)
        high=ndi.maximum_filter(hit[7:].any(0),size=3)
        mask=((support>=3)&high)|((support>=2)&hit[7:].any(0))
        if not upper: mask=(support>=4)|((support>=2)&hit[6:].any(0))
        along=(cell(.32,s),1) if axis==0 else (1,cell(.32,s))
        bridge=(cell(gap,s),1) if axis==0 else (1,cell(gap,s))
        mask=ndi.binary_closing(mask,np.ones(along))
        mask=ndi.binary_opening(mask,np.ones((cell(.27,s),1) if axis==0 else (1,cell(.27,s))))
        mask=ndi.binary_closing(mask,np.ones(bridge))
        full |= mask
    full=ndi.binary_closing(full,np.ones((5,5)))
    full=ndi.maximum_filter(full,size=3)
    # Discard open space at the edges. Disconnected holes need floor or ceiling evidence.
    labels,count=ndi.label(~full)
    slabs=np.zeros(shape,bool)
    floor=((abs(z)<.16)|(abs(z-height)<.16))&(abs(n[:,2])>.76)
    slabs[y[floor],x[floor]]=True
    slabs=ndi.maximum_filter(slabs,size=7)
    sizes=np.bincount(labels.ravel())*s*s
    patches=[]
    for i in np.flatnonzero(sizes>=1.6):
        if i in (0,labels[0,0]): continue
        inside=labels==i
        if floor.sum()>5000 and np.mean(slabs[inside])<.20:continue
        # Remove small burrs, narrow door reveals and free-standing objects.
        inside=ndi.binary_fill_holes(inside)
        w=cell(.48,s)
        inside=ndi.binary_opening(inside,np.ones((w,w)))
        inside=ndi.binary_closing(inside,np.ones((w,w)))
        groups,_=ndi.label(inside)
        for label in np.flatnonzero(np.bincount(groups.ravel())*s*s>=1.6):
            if label>0:patches.append(groups==label)
    return patches,origin,full

def boundary(mask,origin,resolution):
    """Union exact raster cells as row runs, then simplify stair-stepped edges."""
    s=resolution
    spans=[]
    for j in np.flatnonzero(mask.any(axis=1)):
        endpoints=np.flatnonzero(np.diff(np.r_[0,mask[j],0]))
        spans.extend(box(origin[0]+x*s,origin[1]+j*s,origin[0]+X*s,origin[1]+(j+1)*s)
                     for x,X in endpoints.reshape(-1,2))
    shape=unary_union(spans)
    if shape.geom_type!='Polygon':shape=max(shape.geoms,key=lambda x:x.area)
    return ccw(shape.simplify(.20,preserve_topology=True))

