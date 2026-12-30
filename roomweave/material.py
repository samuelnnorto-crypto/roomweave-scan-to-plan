"""Turn orthogonal room faces into non-overlapping wall solids in metres."""
from collections import defaultdict
from shapely.geometry import Polygon, box
from shapely.ops import polylabel, unary_union

def area_point(ring):
    p=Polygon(ring)
    c=p.centroid
    if not p.contains(c) or p.boundary.distance(c)<.48:
        c=polylabel(p,tolerance=.03)
    return c.x,c.y

def edges(ring):
    for a,b in zip(ring,ring[1:]+ring[:1]):
        i=0 if a[0]==b[0] else 1
        if a[i]!=b[i] or a==b:raise ValueError('Expected orthogonal faces with positive length.')
        j=1-i
        start,end=sorted((a[j],b[j]))
        out=1 if (b[j]>a[j])==(i==0) else -1
        yield (i,a[i],start,end,out)

def wall_boxes(rooms,exterior=.20):
    """Sweep horizontal strips. Merge equal spans vertically to get solid strips.

    Macro topology and fitted inner faces come from the mesh. Outer thickness is
    set by the operator. An opposing face up to 0.85 m away can define a partition.
    All work below is on integer millimetres to avoid narrow floating point cells.
    """
    if not .08<=exterior<=.60:raise ValueError('Exterior thickness out of bounds.')
    pad=round(exterior*1000)
    bands=[]
    faces=[]
    polygons=[]
    for i,r in enumerate(rooms):
        ring=[[round(x*1000),round(y*1000)] for x,y in r['points']]
        poly=Polygon(ring)
        if not poly.is_valid or not poly.exterior.is_ccw:raise ValueError('Invalid room ring.')
        polygons.append(poly)
        for axis,val,low,high,out in edges(ring):
            a,b=sorted((val,val+out*pad))
            bands.append((a,low-pad,b,high+pad) if axis==0 else (low-pad,a,high+pad,b))
            faces.append((i,axis,val,low,high,out))
    for i,axis,a,l,h,out in faces:
        if out!=1:continue
        for j,k,b,L,H,out2 in faces:
            s,t=max(l,L),min(h,H)
            if i!=j and axis==k and out2==-1 and 0<b-a<=850 and t-s>=350:
                bands.append((a,s-pad,b,t+pad) if axis==0 else (s-pad,a,t+pad,b))
    if not bands:raise ValueError("No walls found.")
    ys=sorted({v for q in bands for v in (q[1],q[3])}|{v for _,k,v,_,_,_ in faces if k==1})
    active={}
    solids=[]
    for y,Y in zip(ys,ys[1:]):
        mid=(y+Y)/2
        events=defaultdict(int)
        for x,lo,X,hi in bands:
            if lo<mid<hi:events[x]+=1;events[X]-=1
        # A CCW left edge has out=-1. Inside a room subtract a large count.
        for _,k,v,l,h,out in faces:
            if k==0 and l<mid<h:events[v]+=out*(len(bands)+1)
        now={}
        n=0
        for x,d in sorted(events.items()):
            if n<=0<n+d: start=x
            if n>0>=n+d:
                key=(start,x)
                if key in active:
                    rect=active[key];rect[3]=Y
                else:
                    rect=[start,y,x,Y];solids.append(rect)
                now[key]=rect
            n+=d
        active=now
    # Reject overlapping room interiors; the CAD should be safe to edit.
    if abs(sum(p.area for p in polygons)-unary_union(polygons).area)>.001:
        raise ValueError("Room polygons overlap.")
    return [[v/1000 for v in rect] for rect in solids]

def rectangles(doc):
    return wall_boxes(doc['rooms'],doc['settings']['exterior_m'])

def ring_of(rect):
    x,y,X,Y=rect
    return [(x,y),(X,y),(X,Y),(x,Y)]

