"""Generate independent, reproducible wall-surface meshes and dimension references.

The extractor only receives a mesh. No class IDs, model axes or footprints are
embedded. Model dimensions and the rigid transform live in a separate test file.
"""
from pathlib import Path
import json
import numpy as np
import trimesh
from shapely.geometry import Polygon, box
from shapely.ops import triangulate

def rect(x,y,X,Y):
    return [(x,y),(X,y),(X,Y),(x,Y)]

CASES = {
    "courtyard": dict(
        seed=145, yaw=18.7, up='z', fmt='ply', noise=0.006, height=2.72, loss=.065,
        rooms=[[(0,0),(5.36,0),(5.36,2.6),(4.20,2.60),(4.20,6.48),(0,6.48)],
               rect(5.5,0,9.60,2.6), rect(4.34,2.74,9.60,6.48)],
        # Axis of the plane, plane coordinate, interval along it, sill and head.
        holes=[(0,5.43,.90,1.78,0,2.10),(0,4.27,3.18,4.11,0,2.10),
               (1,0,1.52,2.48,0,2.15),(0,0,3.6,5.30,.82,2.13),
               (1,6.48,6.32,8.50,.86,2.14),(0,9.6,.64,1.88,1.10,2.06)],
        furniture=[(.14,.67,.78,2.68,.82),(.15,2.70,.80,3.17,1.93),
                   (1.45,1.18,2.98,2.13,.74),(.53,5.12,3.23,6.14,.68),
                   (7.12,3.46,9.18,5.21,.64),(5.60,.07,8.05,.58,.93),
                   (4.48,5.68,5.72,6.36,1.87),(8.6,1.67,9.45,2.48,.82)]),
    "gallery":dict(
        seed=39,yaw=-29.8,up='y',fmt='obj',noise=.009,height=2.88,loss=.115,
        rooms=[rect(0,0,4.52,7.02),rect(4.68,0,7.48,2.84),
               rect(7.60,0,11.14,2.84),rect(4.68,2.98,11.14,7.02)],
        holes=[(0,4.60,1.28,2.1,0,2.08),(0,4.60,4.72,5.68,0,2.08),
               (1,2.91,8.14,8.96,0,2.08),(1,0,2.81,3.77,0,2.14),
               (1,7.02,1.02,3.46,.71,2.19),(0,11.14,.83,2.11,1.1,2.08),
               (1,7.02,6.04,8.63,.78,2.21)],
        furniture=[(.23,.5,1.03,2.15,.86),(.15,2.2,.84,3.86,.85),
                   (1.7,2.0,3.36,3.01,.76),(1.58,5.54,3.71,6.54,.58),
                   (5.15,.12,7.2,.99,.74),(7.8,.14,8.25,1.85,1.90),
                   (9.86,.97,10.45,2.65,.9),(7.51,4.64,9.86,6.43,.64),
                   (5.07,3.12,6.29,3.56,1.62)])
}

def generate(name, dest, *, seed=None, noise=None, yaw=None, loss=None, up=None):
    c=CASES[name].copy()
    for key,value in (('seed',seed),('noise',noise),('yaw',yaw),('loss',loss),('up',up)):
        if value is not None:c[key]=value
    dest=Path(dest)
    dest.mkdir(exist_ok=True,parents=True)
    r=np.random.default_rng(c['seed'])
    verts=[]; faces=[]; zmax=c['height']
    step=.124
    def panel(axis,loc,a,b,z0,z1,holes=()):
        # Each surface is tiled, then holes and missing returns are removed.
        u=np.linspace(a,b,max(2,int(np.ceil((b-a)/step)+1)))
        v=np.linspace(z0,z1,max(2,int(np.ceil((z1-z0)/step)+1)))
        U,V=np.meshgrid(u,v)
        pts=np.stack((np.full_like(U,loc),U,V),-1) if axis==0 else np.stack((U,np.full_like(U,loc),V),-1)
        j=np.arange(U.size).reshape(U.shape)[:-1,:-1].ravel()
        i=np.stack([j,j+1,j+len(u)+1,j+len(u)],1)
        if axis==0:i=i[:,::-1]
        tris=np.concatenate([i[:,[0,1,2]],i[:,[0,2,3]]])
        cx=U.ravel()[tris].mean(1);cz=V.ravel()[tris].mean(1)
        keep=r.random(len(cx))>c['loss']
        for A,X,l,h,s,t in holes:
            if A==axis and abs(loc-X)<.10:
                keep &= ~((l<cx)&(cx<h)&(s<cz)&(cz<t))
        # Dropped patches create local occlusion rather than only uniform noise.
        if holes and b-a>2.6:
            keep &= ((abs(cx-r.uniform(a,b))>.34)|(abs(cz-r.uniform(.8,1.9))>.50))
        faces.extend(tris[keep]+len(verts))
        verts.extend(pts.reshape(-1,3))
    def top(poly,height):
        for t in triangulate(poly):
            if not poly.covers(t):continue
            faces.append([len(verts)+j for j in range(3)])
            verts.extend([(a,b,height) for a,b in list(t.exterior.coords)[:-1]])
    for pts in c['rooms']:
        poly=Polygon(pts)
        assert poly.is_valid
        top(poly,0); top(poly,zmax)
        for a,b in zip(pts,pts[1:]+pts[:1]):
            ax=0 if a[0]==b[0] else 1
            s,t=sorted((a[1-ax],b[1-ax]))
            panel(ax,a[ax],s,t,0,zmax,c["holes"])
    for x,y,X,Y,h in c['furniture']:
        for k in (x,X):panel(0,k,y,Y,0,h)
        for k in (y,Y):panel(1,k,x,X,0,h)
        top(box(x,y,X,Y),h)
    pts=np.asarray(verts,dtype=np.float64)
    pts+=r.normal(0,c['noise'],pts.shape)
    pts[:,0]+=.006*np.sin(pts[:,1]*1.1+pts[:,2])
    pts[:,1]+=.007*np.sin(pts[:,0]*1.35)
    a=np.deg2rad(c["yaw"]);mat=np.array([[np.cos(a),np.sin(a)],[-np.sin(a),np.cos(a)]])
    offset=r.uniform(-8,8,size=3)
    pts[:,:2]=pts[:,:2]@mat
    pts+=offset
    if c['up']=='y':pts=np.stack([pts[:,0],pts[:,2],-pts[:,1]],axis=1)
    mesh=trimesh.Trimesh(pts,np.asarray(faces),process=False)
    mesh.remove_unreferenced_vertices()
    file=dest/(name+'.'+c['fmt'])
    mesh.export(file)
    ref={k:c[k] for k in ['rooms','up','yaw','height','noise','loss','seed']}
    ref.update(unit='m',offset=offset.tolist(),note="Synthetic reference only. The extraction process does not read this file.")
    (dest/(name+'.reference.json')).write_text(json.dumps(ref,indent=2),encoding='utf-8')
    return file,ref

if __name__=='__main__':
    for name in CASES:
        print(generate(name,'examples')[0])

