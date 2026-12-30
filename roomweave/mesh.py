"""Geometry-only readers. Do not follow paths in an uploaded OBJ or read textures."""
from pathlib import Path
from io import BytesIO
import numpy as np
from plyfile import PlyData

MAX_BYTES = 100*1024*1024
MAX_VERTS = 2_300_000
MAX_FACES = 3_500_000

def _indices(token, count):
    raw = int(token.partition(b'/')[0])
    if raw == 0 or raw < -count:
        raise ValueError("An OBJ face uses an invalid vertex index.")
    return raw - 1 if raw > 0 else count + raw

def _obj(data):
    vertices, faces = [], []
    for line in BytesIO(data):
        s = line.split(b'#',1)[0].split()
        if not s: continue
        if s[0] == b'v':
            if len(s) < 4 or len(vertices) >= MAX_VERTS:
                raise ValueError("Invalid or oversized OBJ vertex list.")
            vertices.append(s[1:4])
        elif s[0] == b'f':
            if len(s) < 4 or len(s) > 2049:
                raise ValueError("Unsupported OBJ polygon.")
            ring = [_indices(tok,len(vertices)) for tok in s[1:]]
            faces.extend((ring[0],a,b) for a,b in zip(ring[1:],ring[2:]))
            if len(faces) > MAX_FACES: raise ValueError("Too many OBJ faces.")
    return np.asarray(vertices,dtype=np.float64), np.asarray(faces,dtype=np.int64)

def _ply(data):
    head = data[:65536].partition(b'end_header')
    if not head[1] or not data.startswith(b'ply'):
        raise ValueError("The PLY header is missing or too large.")
    counts={}
    for row in head[0].splitlines():
        fields = row.split()
        if not fields: continue
        if fields[0]==b'element':
            if len(fields)!=3 or fields[1] not in (b'vertex',b'face',b'edge'):
                raise ValueError("Expected vertex and face elements in PLY.")
            counts[fields[1]]=int(fields[2])
            if counts[fields[1]]<0 or counts[fields[1]]>MAX_FACES:
                raise ValueError("The PLY element count is out of range.")
    if counts.get(b'vertex',0)>MAX_VERTS or not counts.get(b'face',0):
        raise ValueError("A PLY triangle mesh is required. A point cloud alone has no faces.")
    header_face = head[0].split(b'element face ')[-1]
    if b'property list uchar int' in header_face and data.startswith(b'ply\nformat binary'):
        # A binary array reader avoids the cost of a Python object per triangle.
        try:
            doc=PlyData.read(BytesIO(data),known_list_len={'face':{'vertex_indices':3}})
        except (ValueError, KeyError): doc=PlyData.read(BytesIO(data))
    else:
        doc=PlyData.read(BytesIO(data))
    v=doc['vertex']
    points=np.stack([v[k] for k in ('x','y','z')],axis=1).astype(np.float64)
    f=doc['face'].data
    field=next((k for k in ('vertex_indices','vertex_index') if k in f.dtype.names),None)
    if field is None: raise ValueError('Missing PLY vertex_indices.')
    raw=f[field]
    if raw.ndim==2 and raw.shape[1]==3: faces=raw
    else:
        faces=[]
        for ring in raw:
            if not 3<=len(ring)<=2048: raise ValueError("Invalid PLY polygon.")
            faces.extend((ring[0],a,b) for a,b in zip(ring[1:],ring[2:]))
            if len(faces)>MAX_FACES: raise ValueError("Too many faces.")
    return points,np.asarray(faces,dtype=np.int64)

def load_mesh(file, data=None, scale=1.0):
    path=Path(file)
    if not .0001<=scale<=100: raise ValueError("Check scale to metres.")
    if data is None:
        if path.stat().st_size>MAX_BYTES: raise ValueError("Mesh is over the 100 MiB limit.")
        data=path.read_bytes()
    if len(data)>MAX_BYTES: raise ValueError("Mesh is over the 100 MiB limit.")
    suffix=path.suffix.lower()
    if suffix not in ('.obj','.ply'): raise ValueError("Choose a PLY or OBJ mesh.")
    v,f=(_obj if suffix=='.obj' else _ply)(data)
    if v.ndim!=2 or v.shape[1]!=3 or len(v)<8 or not np.isfinite(v).all() or np.max(abs(v))>1e8:
        raise ValueError("The mesh has missing or invalid coordinates.")
    if f.ndim!=2 or f.shape[1]!=3 or len(f)<8 or f.min()<0 or f.max()>=len(v):
        raise ValueError("Missing triangles or invalid face indices.")
    v*=scale
    if np.ptp(v,axis=0).max()>140:
        raise ValueError("The mesh exceeds 140 m. Check the units or crop one floor.")
    return v,f

def rotation(angle_deg):
    a=np.deg2rad(angle_deg)
    return np.array([[np.cos(a),-np.sin(a)],[np.sin(a),np.cos(a)]])

def vertical(v,axis):
    if axis=='y': return v[:,[0,2,1]]*[1,-1,1]
    if axis=='x': return v[:,[1,2,0]]
    if axis=='z': return v.copy()
    raise ValueError('Set up to x, y, z or auto.')

def surface(v,f,rng,budget=345000):
    """Uniform by triangle area, independent of local vertex resolution."""
    a,b,c=v[f[:,0]],v[f[:,1]],v[f[:,2]]
    normals=np.cross(b-a,c-a)
    area=np.linalg.norm(normals,axis=1)*.5
    live=area>1e-10
    if live.sum()<8 or area.sum()<3.: raise ValueError("Insufficient mesh area. Check units.")
    normals[live]/=(2*area[live,None])
    idx=rng.choice(len(area),size=budget,p=area/area.sum())
    x,y=rng.random((2,budget,1))
    r=np.sqrt(x)
    p=(1-r)*a[idx]+r*(1-y)*b[idx]+r*y*c[idx]
    return p,normals[idx]

def orient(p,n,up='auto',yaw=None):
    """Choose gravity from axis-aligned slab coverage, yaw from vertical planes."""
    if up=='auto':
        span=np.ptp(np.percentile(p,[1,99],axis=0),axis=0)
        scores=[]
        for i in range(3):
            v=p[np.abs(n[:,i])>.95,i]
            if len(v)<100 or span[i]<1.65:
                scores.append(0);continue
            d=min(.22,span[i]*.09)
            lo,hi=np.percentile(p[:,i],[2,98])
            scores.append((np.sum(v<lo+d)+np.sum(v>hi-d))/max(2.2,span[i])**.8)
        up='xyz'[int(np.argmax(scores))]
        if not max(scores):raise ValueError("No slab direction. Please set the up axis.")
    pp=vertical(p,up)
    nn=vertical(n,up)
    a,b=np.percentile(pp[:,2],[1,99])
    if not 1.65<b-a<8.:raise ValueError("Check the up axis and units. Use one level.")
    z=pp[np.abs(nn[:,2])>.72,2]
    def level(lo,hi,fallback):
        zz=z[(z>lo)&(z<hi)]
        if len(zz)<.01*len(pp):return float(fallback)
        h,edges=np.histogram(zz,bins=max(5,round((hi-lo)/.05)),range=(lo,hi))
        mode=edges[h.argmax()]+.025
        return float(np.median(zz[np.abs(zz-mode)<.10]))
    base=level(a-.32,a+(b-a)*.19,a)
    ceil=level(b-(b-a)*.19,b+.32,b)
    pp[:,2]-=base
    h=ceil-base
    side=(abs(nn[:,2])<.25)&(pp[:,2]>.36)&(pp[:,2]<h-.18)
    if side.sum()<500: raise ValueError("Not enough wall evidence.")
    ang=np.arctan2(nn[side,1],nn[side,0])
    vote=np.mean(np.exp(4j*ang))
    if yaw is None:
        if abs(vote)<.22:raise ValueError("No clear pair of perpendicular wall axes.")
        initial=.25*np.angle(vote)
        residual=np.angle(np.exp(4j*(ang-initial)))*.25
        close=np.abs(residual)<np.deg2rad(12)
        yaw=float(np.rad2deg(initial+np.median(residual[close])))
        # A long continuous wall can have many locally noisy face normals.
        # Refine the common axis using translation-invariant projected density.
        if abs(vote)<.90:
            sample=pp[side,:2][::max(1,int(side.sum()/40000))]
            sample=sample-np.mean(sample,axis=0)
            def score(theta):
                projected=sample@rotation(theta)
                total=0.
                for v in projected.T:
                    loc=(v-v.min())/.045
                    i=loc.astype(int)
                    h=np.bincount(i,weights=1-(loc-i),minlength=i.max()+2)
                    h+=np.bincount(i+1,weights=loc-i,minlength=len(h))
                    total+=float(np.dot(h,h))
                return total
            choices=yaw+np.arange(-4.,4.05,.1)
            yaw=choices[np.argmax([score(a) for a in choices])]
    pp[:,:2]=pp[:,:2]@rotation(yaw)
    nn[:,:2]=nn[:,:2]@rotation(yaw)
    return pp,nn,dict(up=up,yaw_deg=round(float(yaw),6),floor_m=round(base,5),
                      height_m=round(h,4),direction_strength=round(float(abs(vote)),3))

