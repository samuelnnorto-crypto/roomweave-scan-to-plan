/* Metric geometry shared by the inspector, renderer and CAD writer.
   Lines follow the interior faces of a CCW polygon. World Y points up. */
function createGeometry() {
  'use strict';
  const mm = x=>Math.round(x*1000);
  const round = x=>mm(x)/1000;
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  const pt=(p,i)=>p[(i+p.length)%p.length];
  const area=p=>p.reduce((s,[x,y],i)=>s+x*pt(p,i+1)[1]-y*pt(p,i+1)[0],0)/2;
  function edge(p,i) {
    const a=pt(p,i),b=pt(p,i+1),axis=a[0]===b[0]?0:1,j=1-axis;
    const dir=(b[j]>a[j])===(axis===0)?1:-1;
    return {a,b,i,axis,dir,v:a[axis],l:Math.min(a[j],b[j]),h:Math.max(a[j],b[j])};
  }
  function edges(p) {return p.map((_,i)=>edge(p,i));}
  function bounds(arr) {
    let x=Infinity,y=x,X=-x,Y=X;
    arr.forEach(([a,b])=>{x=Math.min(x,a);y=Math.min(y,b);X=Math.max(X,a);Y=Math.max(Y,b);});
    return {x,y,X,Y,w:X-x,h:Y-y,cx:(X+x)/2,cy:(Y+y)/2};
  }
  function inside(p,x,y) {
    let result=false;
    for (let i=0,j=p.length-1;i<p.length;j=i++) {
      const a=p[i],b=p[j];
      if ((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) result=!result;
    }
    return result;
  }
  function distance(e,x,y) {
    const p=[x,y],d=p[1-e.axis];
    return Math.hypot(p[e.axis]-e.v,d-clamp(d,e.l,e.h));
  }
  function center(p) {
    let x=0,y=0;
    p.forEach(([a,b],i)=>{const [c,d]=pt(p,i+1),v=a*d-b*c;x+=(a+c)*v;y+=(b+d)*v;});
    const den=6*area(p);x/=den;y/=den;
    const B=bounds(p),ee=edges(p);
    const test=(u,v)=>Math.min(...ee.map(e=>distance(e,u,v)));
    if (inside(p,x,y)&&test(x,y)>.48) return [x,y];
    let best=-1;
    for(let i=1;i<30;i++)for(let j=1;j<30;j++){
      const u=B.x+i*B.w/30,v=B.y+j*B.h/30;
      if(!inside(p,u,v))continue;
      const score=test(u,v)-.14*Math.hypot(u-B.cx,v-B.cy);
      if(score>best){best=score;x=u;y=v;}
    }
    return [x,y];
  }
  function across(p,i) {
    const a=edge(p,i);
    const mid=(a.l+a.h)/2;
    let best=Infinity;
    for (const b of edges(p)){
      if(b.axis!==a.axis||b.dir===a.dir||mid<b.l||mid>=b.h)continue;
      const length=(a.v-b.v)*a.dir;
      if(length>.0001&&length<best)best=length;
    }
    return round(best);
  }
  function conflict(a,b,margin) {
    if(a.axis===b.axis)return Math.abs(a.v-b.v)<margin&&Math.min(a.h,b.h)-Math.max(a.l,b.l)>-margin;
    return a.v>b.l-margin&&a.v<b.h+margin&&b.v>a.l-margin&&b.v<a.h+margin;
  }
  function valid(rooms) {
    if(!Array.isArray(rooms)||!rooms.length||rooms.length>60)return false;
    const pool=[];
    for(const r of rooms){
      const p=r.points;
      if(!Array.isArray(p)||p.length<4||p.length>128||p.length%2||!p.every(q=>Array.isArray(q)&&q.length===2&&q.every(n=>Number.isFinite(n)&&Math.abs(n)<=160)))return false;
      if(area(p)<.36)return false;
      const ee=edges(p);
      for(let i=0;i<ee.length;i++){
        const a=ee[i];
        if(a.h-a.l<.08||a.a[a.axis]!==a.b[a.axis]||pt(ee,i+1).axis===a.axis)return false;
        for(let j=i+2;j<ee.length;j++){
          if(i===0&&j===ee.length-1)continue;
          if(conflict(a,ee[j],.04))return false;
        }
      }
      for(const other of pool){
        if(inside(p,...other.p[0])||inside(other.p,...p[0]))return false;
        for(const a of ee)for(const b of other.ee)if(conflict(a,b,.03999))return false;
      }
      pool.push({p,ee});
    }
    return true;
  }
  // The integer sweep also used by the Python exporter. No internal overlaps.
  function walls(rooms,thickness) {
    const pad=mm(thickness),bands=[],faces=[],ys=new Set();
    function add(axis,a,b,s,t){
      const l=Math.min(a,b),h=Math.max(a,b);
      const q=axis===0?[l,s-pad,h,t+pad]:[s-pad,l,t+pad,h];
      bands.push(q);ys.add(q[1]);ys.add(q[3]);
    }
    rooms.forEach((r,id)=>{
      for(const e of edges(r.points)){
        const a=mm(e.v),l=mm(e.l),h=mm(e.h);
        add(e.axis,a,a+e.dir*pad,l,h);
        if(e.axis===1)ys.add(a);
        faces.push({id,k:e.axis,v:a,l,h,dir:e.dir});
      }
    });
    for(const a of faces)if(a.dir===1)for(const b of faces) {
      if(a.id===b.id||a.k!==b.k||b.dir!==-1||b.v<=a.v||b.v-a.v>850)continue;
      const s=Math.max(a.l,b.l),t=Math.min(a.h,b.h);
      if(t-s>=350)add(a.k,a.v,b.v,s,t);
    }
    const cuts=Array.from(ys).sort((a,b)=>a-b),solid=[];
    let active=new Map();
    for(let i=1;i<cuts.length;i++){
      const y=cuts[i-1],Y=cuts[i],mid=(y+Y)/2,events=new Map();
      function push(x,d){events.set(x,(events.get(x)||0)+d);}
      for(const [x,l,X,h] of bands)if(l<mid&&mid<h){push(x,1);push(X,-1);}
      for(const f of faces)if(f.k===0&&f.l<mid&&mid<f.h)push(f.v,f.dir*(bands.length+1));
      let start,n=0;
      const now=new Map();
      for(const [x,d] of Array.from(events).sort((a,b)=>a[0]-b[0])){
        if(n<=0&&n+d>0)start=x;
        if(n>0&&n+d<=0){
          const k=start+','+x;let rect=active.get(k);
          if(rect)rect[3]=Y;
          else {rect=[start,y,x,Y];solid.push(rect);}
          now.set(k,rect);
        }
        n+=d;
      }
      active=now;
    }
    return solid.map(q=>q.map(v=>v/1000));
  }
  function ring([x,y,X,Y]){return [[x,y],[X,y],[X,Y],[x,Y]];}
  function calc(doc) {
    let total=0;
    for (const r of doc.rooms){const a=area(r.points);r.area_m2=round(a);total+=a;}
    doc.area_m2=round(total);
    doc.walls=walls(doc.rooms,doc.settings.exterior_m).map(ring);
    return doc;
  }
  function cad(doc) {
    const buf=[];
    const g=(code,v)=>buf.push(String(code),String(v));
    const sec=n=>{g(0,'SECTION');g(2,n);};
    const end=()=>g(0,'ENDSEC');
    let handle=0x90;
    const id=()=>g(5,(handle++).toString(16).toUpperCase());
    const B=bounds(doc.walls.flat());
    if(doc.credit){g(999,doc.credit.replace(/[\r\n]/g,' ').slice(0,210));g(999,(doc.doi||'')+' https://creativecommons.org/licenses/by/4.0/');}
    sec('HEADER');g(9,'$ACADVER');g(1,'AC1024');g(9,'$INSUNITS');g(70,6);
    g(9,'$MEASUREMENT');g(70,1);g(9,'$LUNITS');g(70,2);g(9,'$LUPREC');g(70,3);
    g(9,'$EXTMIN');g(10,B.x);g(20,B.y);g(30,0);
    g(9,'$EXTMAX');g(10,B.X);g(20,B.Y);g(30,0);end();
    sec('TABLES');
    const table=(name,size)=>{g(0,'TABLE');g(2,name);id();g(100,'AcDbSymbolTable');g(70,size);};
    table('LTYPE',1);
    g(0,'LTYPE');id();g(100,'AcDbSymbolTableRecord');g(100,'AcDbLinetypeTableRecord');
    g(2,'CONTINUOUS');g(70,0);g(3,'Solid line');g(72,65);g(73,0);g(40,0);g(0,'ENDTAB');
    table('LAYER',4);
    for (const [name,color,weight] of [['0',7,25],['walls',7,35],['rooms',4,13],['labels',3,18]]){
      g(0,'LAYER');id();g(100,'AcDbSymbolTableRecord');g(100,'AcDbLayerTableRecord');
      g(2,name);g(70,0);g(62,color);g(6,'CONTINUOUS');g(370,weight);
    }
    g(0,'ENDTAB');end();sec('ENTITIES');
    function entity(kind,layer,sub){
      g(0,kind);id();g(100,'AcDbEntity');g(8,layer);g(100,sub);
    }
    function poly(p,layer) {
      entity('LWPOLYLINE',layer,'AcDbPolyline');g(90,p.length);g(70,1);
      p.forEach(([x,y])=>{g(10,round(x));g(20,round(y));});
    }
    for(const p of doc.walls)poly(p,'walls');
    for(const room of doc.rooms){
      poly(room.points,'rooms');const [x,y]=center(room.points);
      for(const [label,dy,h] of [[room.name,.115,.15],[area(room.points).toFixed(2)+' m2',-.15,.115]]) {
        entity('TEXT','labels','AcDbText');g(10,round(x));g(20,round(y+dy));g(30,0);
        g(40,h);g(1,label.replace(/[\u0000-\u001f]/g,' ').replace(/%%/g,'% %'));g(72,1);
        g(11,round(x));g(21,round(y+dy));g(31,0);g(100,'AcDbText');g(73,2);
      }
    }
    end();g(0,'EOF');return buf.join('\r\n')+'\r\n';
  }
  return {area,mm,round,clamp,edge,edges,bounds,inside,distance,center,across,valid,walls,ring,calc,cad};
}
const G=createGeometry();

