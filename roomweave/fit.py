"""Refit raster boundaries to source returns, never to the reference geometry."""
from collections import defaultdict
import numpy as np
from scipy.ndimage import gaussian_filter1d
from shapely.geometry import Polygon

def axis_edges(poly):
    """Merge each run of nearly collinear edges before fitting straight lines."""
    ring=list(poly.exterior.coords)
    lines=[]
    for a,b in zip(ring,ring[1:]):
        d=np.subtract(b,a)
        axis=0 if abs(d[1])>abs(d[0]) else 1
        if lines and lines[-1][0]==axis:
            lines[-1][2]=b
        else:lines.append([axis,a,b])
    if len(lines)>1 and lines[0][0]==lines[-1][0]:
        lines[0][1]=lines.pop()[1]
    if len(lines)<4:raise ValueError('Irregular footprint. Try a different gap setting.')
    return lines

def fit_line(axis,a,b,points,resolution):
    """Look outward from each side of a CCW erosion. Fit the nearest supported face."""
    t=1-axis
    lo,hi=sorted((a[t],b[t]))
    normal=np.sign(b[t]-a[t])*(1 if axis==0 else -1)
    base=(a[axis]+b[axis])/2
    guess=base+normal*resolution*2.9
    pad=min(.11,(hi-lo)*.1)
    keep=(points[:,t]>lo+pad)&(points[:,t]<hi-pad)&(abs(points[:,axis]-guess)<.24)
    along=points[keep,t]
    values=points[keep,axis]
    if len(values)<12: return guess
    edges=np.linspace(guess-.24,guess+.24,97)
    hist,_=np.histogram(values,bins=edges)
    loc=(edges[:-1]+edges[1:])/2
    quality=gaussian_filter1d(hist.astype(float),3.0)*(.12+np.exp(-.5*((loc-guess)/.088)**2))
    mode=loc[np.argmax(quality)]
    near=abs(values-mode)<.062
    if near.sum()<10:return guess
    # Cap the weight of dense patches using one estimate per short span.
    bins=np.floor((along[near]-lo)/.18).astype(int)
    good=values[near]
    medians=[np.median(good[bins==i]) for i in np.unique(bins) if np.sum(bins==i)>=2]
    return np.median(medians) if medians else mode

def evidence(points,a,b):
    """Return coverage by 20 cm spans and residuals to the closest visible skin.

    The residual is a goodness-of-fit diagnostic, not a survey accuracy claim.
    """
    axis=0 if a[0]==b[0] else 1
    t=1-axis
    lo,hi=sorted((a[t],b[t]))
    n=max(1,round((hi-lo)/.20))
    delta=abs(points[:,axis]-a[axis])
    keep=(points[:,t]>lo)&(points[:,t]<hi)&(delta<.15)
    vals=delta[keep]
    along=points[keep,t]
    if len(vals)<6:return dict(coverage=0.,residual_mm=None,review=True)
    bins=np.clip(np.floor(n*(along-lo)/(hi-lo)).astype(int),0,n-1)
    dist=[np.percentile(vals[bins==i],35) for i in range(n) if np.sum(bins==i)>=3]
    cov=sum(d<=.065 for d in dist)/n
    res=round(float(np.percentile(dist,90))*1000) if dist else None
    return dict(coverage=round(cov,2),residual_mm=res,
                review=bool(cov<.77 or res is None or res>50))

def face_clouds(p,n,height):
    common=(p[:,2]>.38)&(p[:,2]<height-.20)&(abs(n[:,2])<.42)
    return [p[common&(abs(n[:,i])>.77),:2] for i in (0,1)]

def square(polys,clouds,resolution):
    edges=[]
    for poly in polys:
        fitted=[]
        for axis,a,b in axis_edges(poly):
            v=fit_line(axis,a,b,clouds[axis],resolution)
            fitted.append([axis,v,abs(a[1-axis]-b[1-axis])])
        edges.append(fitted)
    # Treat near-coincident planes as flush. Do not collapse thin partitions.
    for axis in (0,1):
        faces=sorted([line for group in edges for line in group if line[0]==axis],key=lambda e:e[1])
        groups=[]
        for line in faces:
            if not groups or line[1]-groups[-1][0][1]>.026:groups.append([])
            groups[-1].append(line)
        for group in groups:
            coord=np.average([q[1] for q in group],weights=[max(.01,q[2]) for q in group])
            for line in group:line[1]=float(np.round(coord,3))
    # Opposite directions can collapse to one scanned plane. Reserve a clearly
    # flagged 80 mm provisional partition. Never report that as measured thickness.
    provisional=set()
    refs=[]
    for j,lines in enumerate(edges):
        for i,(k,val,_) in enumerate(lines):
            a,b=lines[i-1][1],lines[(i+1)%len(lines)][1]
            direction=1 if (b>a)==(k==0) else -1
            refs.append((j,i,k,val,min(a,b),max(a,b),direction))
    for j,i,k,v,s,t,d in refs:
        for J,I,K,V,S,T,D in refs:
            if j!=J and k==K and d==-D and abs(v-V)<.040 and min(t,T)>max(s,S):
                provisional.add((j,i))
    for j,i,k,v,s,t,d in refs:
        if (j,i) in provisional:edges[j][i][1]=round(v-.040*d,3)
    rooms=[]
    for lines,source in zip(edges,polys):
        ring=[]
        for j,(axis,v,_) in enumerate(lines):
            prev=lines[j-1][1]
            ring.append([v,prev] if axis==0 else [prev,v])
        poly=Polygon(ring)
        if not poly.is_valid or not poly.exterior.is_ccw or poly.area<1.4 or poly.area/source.area>2.2:
            raise ValueError("A room is ambiguous. Change the gap setting or crop the mesh.")
        if any(poly.intersection(Polygon(r['points'])).area>.000001 for r in rooms):
            raise ValueError("Intersecting rooms. Inspect this scan before exporting.")
        quality=[evidence(clouds[q[0]],a,b) for q,a,b in zip(lines,ring,ring[1:]+ring[:1])]
        for i,q in enumerate(quality):
            if (len(rooms),i) in provisional:q.update(review=True,assumed_partition=True)
        rooms.append(dict(points=ring,quality=quality,area_m2=round(poly.area,3)))
    rooms.sort(key=lambda r:Polygon(r['points']).centroid.x)
    shift=np.min([v for r in rooms for v in r['points']],axis=0)
    for i,room in enumerate(rooms):
        room["id"]=f"R{i+1:02d}"
        room["name"]=f"Room {i+1:02d}"
        room["points"]=np.round(np.subtract(room["points"],shift),3).tolist()
    return rooms,shift

