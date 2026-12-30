"""Metric DXF, readable metric drawing, editable interchange and review data."""
from pathlib import Path
import json, base64
import numpy as np
import ezdxf
from ezdxf.enums import TextEntityAlignment
from PIL import Image,ImageDraw,ImageFont
from .material import rectangles,ring_of,area_point
from shapely.geometry import Polygon
from shapely.ops import polylabel

def write_dxf(doc,path):
    cad=ezdxf.new("R2010",units=ezdxf.units.M)
    if doc.get("credit"):
        cad.ezdxf_metadata()["Source"]=doc["credit"]
        cad.ezdxf_metadata()["Attribution"]=doc["doi"]+" CC BY 4.0 https://creativecommons.org/licenses/by/4.0/"
    cad.header["$MEASUREMENT"]=1
    cad.header["$LUNITS"]=2
    cad.header["$LUPREC"]=3
    cad.header["$INSUNITS"]=6
    cad.layers.add("walls",color=7,lineweight=35)
    cad.layers.add("rooms",color=4,lineweight=13)
    cad.layers.add("labels",color=3,lineweight=18)
    model=cad.modelspace()
    for rect in rectangles(doc):
        model.add_lwpolyline(ring_of(rect),close=True,dxfattribs={'layer':'walls'})
    for room in doc["rooms"]:
        pts=room['points']
        model.add_lwpolyline(pts,close=True,dxfattribs={'layer':'rooms'})
        x,y=area_point(pts)
        for label,dy,h in [(room['name'],.115,.15),(f"{room['area_m2']:.2f} m2",-.15,.115)]:
            model.add_text(label,height=h,dxfattribs={'layer':'labels'}).set_placement((x,y+dy),align=TextEntityAlignment.MIDDLE_CENTER)
    from ezdxf import zoom
    zoom.extents(model,factor=1.18)
    cad.saveas(path)

def pack_points(doc,cloud,cap=70000):
    h=doc['pose']['height_m']
    lo=np.min([v for r in doc['rooms'] for v in r['points']],axis=0)
    hi=np.max([v for r in doc['rooms'] for v in r['points']],axis=0)
    sel=(cloud[:,2]>=-.16)&(cloud[:,2]<=h+.12)&np.all((cloud[:,:2]>lo-.34)&(cloud[:,:2]<hi+.34),axis=1)
    valid=cloud[sel]
    # Cap horizontal surfaces in the preview only. Extraction already used all samples.
    slab=(valid[:,2]<.12)|(valid[:,2]>h-.13)
    rng=np.random.default_rng(240)
    valid=valid[(~slab)|(rng.random(len(valid))<.19)]
    if len(valid)>cap: valid=valid[rng.choice(len(valid),cap,replace=False)]
    step=.001 if np.max(abs(valid))<32.76 else .005
    quant=np.round(valid/step).astype('<i2')
    return dict(step_m=step,count=len(quant),xyz_i16le=base64.b64encode(quant.tobytes()).decode('ascii'))

def project(doc,cloud):
    return {**doc,"walls":[ring_of(q) for q in rectangles(doc)],"cloud":pack_points(doc,cloud)}

def write_png(doc,path,title=None,kind="Mesh",size=(2100,1440)):
    """Render a vector-derived plan sheet directly from the exported boundaries."""
    W,H=size; k=W/2100
    U=lambda x:round(x*k)
    ink='#132f3b'; teal='#087a76'; muted='#536f78';line='#cbd9da'
    paper=Image.new('RGB',(W,H),'#f8faf9');p=ImageDraw.Draw(paper)
    folder=Path(__file__).parent/'fonts'
    def text(x,y,label,pt,fill=ink,bold=False,anchor="lm"):
        font=ImageFont.truetype(str(folder/("Bold.ttf" if bold else "Medium.ttf")),U(pt))
        p.text((U(x),U(y)),label,font=font,fill=fill,anchor=anchor)
    def rule(coords,col=line,w=2):
        p.line([U(v) for v in coords],fill=col,width=U(w))
    def rect(coords,col):
        p.rectangle([U(v) for v in coords],fill=col)
    rect((0,0,2100,182),'#ffffff')
    rect((74,52,86,130),teal)
    text(110,63,"ROOMWEAVE    /    PLAN VIEW",23,teal,True)
    title=title or Path(doc["file"]).stem[:36]
    text(108,120,title,46,ink,True)
    text(2026,64,kind.upper(),23,muted,True,'rm')
    text(2026,118,f"{len(doc['rooms'])} rooms     /     {doc['area_m2']:.2f} m²",36,ink,True,'rm')
    rule((0,182,2100,182));rule((74,1286,2026,1286))
    wall_rects=rectangles(doc)
    x0=min(w[0] for w in wall_rects);x1=max(w[2] for w in wall_rects)
    y0=min(w[1] for w in wall_rects);y1=max(w[3] for w in wall_rects)
    span=x1-x0;deep=y1-y0
    schedule=5<=len(doc['rooms'])<=12
    center_x=785 if schedule else 1050
    scale=min((1050 if schedule else 1656)/span,810/deep)
    left=center_x-scale*span/2;bot=766+scale*deep/2
    def xy(x,y):return left+(x-x0)*scale,bot-(y-y0)*scale
    right,top=xy(x1,y1)
    for i in range(-2,int(span*2)+3):
        x=xy(x0+i/2,0)[0]
        rule((x,top-36,x,bot+36),'#eaf0ef',1)
    for i in range(-1,int(deep*2)+2):
        y=xy(0,y0+i/2)[1]
        rule((left-38,y,right+38,y),'#eaf0ef',1)
    for room in doc['rooms']:
        p.polygon([(U(x),U(y)) for x,y in (xy(*pt) for pt in room['points'])],fill='#e3f3f0')
    for a,b,c,d in wall_rects:
        rect((*xy(a,d),*xy(c,b)),ink)
    reviews=0
    if schedule:
        text(1440,320,'Room schedule',31,ink,True)
        text(1440,375,'ID',21,muted,True)
        text(1548,375,'Room',21,muted,True)
        text(1980,375,'Net area',21,muted,True,'rm')
        rule((1440,400,1980,400))
    for index,room in enumerate(doc['rooms']):
        ring=room['points']
        x,y=xy(*area_point(ring));pt=min(35,max(22,int(scale*.27)))
        if schedule:
            shape=Polygon(ring)
            label=shape.centroid
            if not shape.contains(label) or shape.boundary.distance(label)*scale<34:
                label=polylabel(shape,tolerance=.025)
            x,y=xy(label.x,label.y)
            text(x,y,room['id'],min(26,max(17,int(scale*.29))),ink,True,'mm')
            row_y=438+64*index
            text(1440,row_y,room['id'],22,teal,True)
            text(1548,row_y,room['name'][:19],22,ink,False)
            text(1980,row_y,f"{room['area_m2']:.2f} m²",22,ink,True,'rm')
            rule((1440,row_y+31,1980,row_y+31),line,1)
        else:
            radius=Polygon(ring).boundary.distance(Polygon(ring).centroid)*scale
            if radius>=47:
                text(x,y-18,room['name'][:20],pt,ink,True,'mm')
                text(x,y+25,f"{room['area_m2']:.2f} m²",pt-3,teal,False,'mm')
            else:text(x,y,room['id'],max(14,min(21,round(radius*.5))),ink,True,'mm')
        for j,q in enumerate(room['quality']):
            if q['review']:
                reviews+=1
                a=xy(*ring[j]);b=xy(*ring[(j+1)%len(ring)])
                rule((*a,*b),'#d78220',7)
    dy=top-69
    rule((left,dy,right,dy),muted)
    for x in (left,right):
        rule((x,dy-12,x,top-10),muted)
        rule((x-8,dy+9,x+8,dy-9),muted,3)
    text(center_x,dy-27,f"{span:.3f} m",27,muted,True,'mm')
    dx=left-58
    rule((dx,top,dx,bot),muted)
    for y in (top,bot):
        rule((dx-10,y,left-10,y),muted)
        rule((dx-8,y+9,dx+8,y-9),muted,3)
    text(dx-20,(top+bot)/2,f"{deep:.3f} m",26,muted,True,'rm')
    line1=f"Exterior setting {round(doc['settings']['exterior_m']*1000)} mm   /   Overall dimensions include exterior walls"
    text(74,1333,line1,24,muted)
    intro='Reference-assisted edit.' if doc.get('reviewed') else 'Automatic draft.'
    text(74,1381,intro+' Check openings and dimensions on site before use.',24,ink,True)
    if reviews:
        rect((1136,1324,1162,1341),'#d78220');text(1176,1332,f"{reviews} faces to check",24,ink,True)
    bar=2026-2*scale
    rect((bar,1357,bar+scale,1371),ink);rect((bar+scale,1357,2026,1371),teal)
    text(bar,1324,"0",23,muted,True)
    text(2026,1324,"2 m",23,ink,True,'rm')
    if 'credit' in doc:
        src="D. Hagmann, ARDIG" if "6665294" in doc["doi"] else "A. Fernández Copóns et al."
        doi=doc["doi"].split("doi.org/")[-1]
        text(74,1418,f"Adapted from {src}   /   doi.org/{doi}   /   CC BY 4.0",18,muted)
    paper.save(path,format="PNG",optimize=True)

def export_bundle(doc,cloud,directory,stem=None,title=None,kind='Mesh'):
    out=Path(directory)
    out.mkdir(parents=True,exist_ok=True)
    base=stem or Path(doc['file']).stem
    if Path(base).name!=base or base in {'.','..',''}: raise ValueError("Supply a simple filename stem.")
    full=project(doc,cloud)
    write_dxf(doc,out/(base+'.dxf'))
    write_png(doc,out/(base+'.png'),title,kind)
    (out/(base+'.roomweave.json')).write_text(json.dumps(full,separators=(',',':'),ensure_ascii=False,allow_nan=False),encoding='utf-8')
    plain={k:v for k,v in full.items() if k!='cloud'}
    (out/(base+'.json')).write_text(json.dumps(plain,indent=2,ensure_ascii=False,allow_nan=False),encoding='utf-8')
    return full

