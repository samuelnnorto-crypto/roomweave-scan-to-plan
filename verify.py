"""Independent comparisons after reconstruction. Nothing here feeds the extractor."""
import json,math,argparse
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import Polygon
from shapely.ops import unary_union
from scipy.optimize import linear_sum_assignment, minimize
from roomweave.mesh import rotation

def sample_boundary(shape):
    curve=shape.exterior
    # Uniform surface length weights within each closed ring, at most 10 mm per step.
    steps=int(math.ceil(curve.length/.01))
    return shapely.line_interpolate_point(curve,np.arange(steps)*curve.length/steps)

def pair(pred,truth):
    a=np.asarray(pred,dtype=object)[:,None]
    b=np.asarray(truth,dtype=object)[None,:]
    intersection=shapely.area(shapely.intersection(a,b))
    matrix=intersection/(shapely.area(a)+shapely.area(b)-intersection)
    i,j=linear_sum_assignment(matrix,maximize=True)
    return i,j,matrix[i,j]

def compare(pred,truth):
    i,j,values=pair(pred,truth)
    by_truth={int(t):(int(q),float(score)) for q,t,score in zip(i,j,values) if score>=.50}
    hits=0;total=0;errors=[];rows=[]
    for k,poly in enumerate(truth):
        ref=sample_boundary(poly);total+=len(ref)
        row={"reference":k+1,"reference_area_m2":round(poly.area,3),"match":None}
        if k in by_truth:
            pi,score=by_truth[k]
            other=pred[pi]
            ds=shapely.distance(ref,other.exterior)
            reverse=shapely.distance(sample_boundary(other),poly.exterior)
            errors.extend(ds.tolist()+reverse.tolist())
            hits+=int((ds<=.05).sum())
            row.update(match=pi+1,iou=round(score,4),predicted_area_m2=round(other.area,3),
                       reference_perimeter_within_50mm=round(float(np.mean(ds<=.05)),4),
                       p95_bidirectional_mm=round(float(np.percentile(np.r_[ds,reverse],95))*1000,1))
        rows.append(row)
    return dict(detected=len(pred),expected=len(truth),matched=len(by_truth),
                net_m2=round(sum(x.area for x in pred),3),reference_m2=round(sum(x.area for x in truth),3),
                reference_perimeter_within_50mm=round(hits/total,4),
                worst_bidirectional_mm=round(float(max(errors))*1000,1) if errors else None,
                p95_bidirectional_mm=round(float(np.percentile(errors,95))*1000,1) if errors else None,
                rooms=rows)

def controlled(doc,ref):
    pose=doc['pose']
    def transform(p):
        raw=np.asarray(p)@rotation(-ref['yaw'])+np.asarray(ref['offset'])[:2]
        return raw@rotation(pose['yaw_deg'])-pose['origin_xy_m']
    truth=[Polygon(transform(r)) for r in ref['rooms']]
    pred=[Polygon(r['points']) for r in doc['rooms']]
    return compare(pred,truth)

def align_ifc(doc,reference):
    """One global rigid transformation, four quarter-turns and XY translation.

    The coordinate systems are unrelated. Maximise one-to-one IoU for registration
    only. No local offsets, warping or scale fitting. This is a post-fit diagnostic.
    """
    ref=[Polygon(v) for v in reference.values()]
    raw=[np.asarray(r['points']) for r in doc['rooms']]
    def middle(a):
        x,y,X,Y=unary_union(a).bounds
        return np.array([(x+X)/2,(y+Y)/2])
    midpoint=middle(ref)
    best=None
    for angle in (0,90,180,270):
        arr=[np.round(q@rotation(angle),6) for q in raw]
        center=midpoint-middle([Polygon(q) for q in arr])
        def loss(xy):
            _,_,iou=pair([Polygon(q+xy) for q in arr],ref)
            return -float(iou.sum())
        probes=[center+offset for offset in ((0,0),(.4,0),(-.4,0),(0,.4),(0,-.4))]
        start=min(probes,key=loss)
        result=minimize(loss,start,method='Powell',bounds=[(x-1.1,x+1.1) for x in center],
                        options={'xtol':.0002,'ftol':.00001,'maxiter':20})
        trial=(result.fun,angle,result.x,[Polygon(q+result.x) for q in arr])
        if best is None or trial[0]<best[0]:best=trial
    _,angle,shift,polys=best
    report=compare(polys,ref)
    report["registration"]={"matrix_angle_deg":angle,"translation_m":np.round(shift,5).tolist()}
    for row,name in zip(report['rooms'],reference):
        row['space']=name
    return report

def audit(root,examples,benchmark):
    read=lambda path:json.loads(path.read_text(encoding="utf-8"))
    summary={}
    for stem in ("courtyard","gallery"):
        doc=read(root/"plans"/stem/(stem+'.json'))
        summary[stem]=controlled(doc,read(examples/(stem+'.reference.json')))
    for case in "CD":
        stem="apartment-"+case.lower()
        doc=read(root/"plans"/stem/(stem+'.json'))
        reference=read(benchmark/('apartment'+case+'-reference.json'))
        summary[stem]=align_ifc(doc,reference)
    for k,v in summary.items():print(k,{key:x for key,x in v.items() if key!='rooms'})
    return summary

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('deliverable',type=Path)
    p.add_argument('--reference',type=Path,default=Path('references'))
    p.add_argument('--examples',type=Path,default=Path('examples'))
    p.add_argument('--save',type=Path,default=Path('verification.json'))
    args=p.parse_args()
    scores=audit(args.deliverable,args.examples,args.reference)
    args.save.write_text(json.dumps(scores,indent=2),encoding='utf-8')

