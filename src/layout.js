/* Topology edits use a small coordinate grid from the actual room vertices.
   Only a single non-self-intersecting ring is accepted for each new room. */
const Layout=(()=>{
  function outline(rings,extraX,extraY,include){
    const sorted=arr=>Array.from(new Set(arr.map(G.mm))).sort((a,b)=>a-b).map(v=>v/1000);
    const pts=rings.flat(),xs=sorted(pts.map(p=>p[0]).concat(extraX)),ys=sorted(pts.map(p=>p[1]).concat(extraY));
    const width=xs.length,edges=new Map();
    if(width*ys.length>28000)return null;
    function add(a,b){
      const reverse=b+':'+a;
      if(edges.has(reverse))edges.delete(reverse);else edges.set(a+':'+b,[a,b]);
    }
    for(let j=0;j<ys.length-1;j++)for(let i=0;i<width-1;i++){
      const x=(xs[i]+xs[i+1])*.5,y=(ys[j]+ys[j+1])*.5;
      if(!include(x,y))continue;
      const a=j*width+i,b=a+1,c=b+width,d=a+width;
      add(a,b);add(b,c);add(c,d);add(d,a);
    }
    if(!edges.size)return null;
    const next=new Map();
    for(const [a,b] of edges.values()){
      if(next.has(a))return null;
      next.set(a,b);
    }
    const seed=next.keys().next().value,loop=[];
    for(let i=seed;i!==undefined&&loop.length<=next.size;){
      loop.push([xs[i%width],ys[Math.floor(i/width)]]);
      i=next.get(i);if(i===seed)break;
    }
    if(loop.length!==next.size)return null;
    return loop.filter((p,i)=>{
      const a=loop[(i-1+loop.length)%loop.length],b=loop[(i+1)%loop.length];
      return a[0]!==b[0]&&a[1]!==b[1];
    });
  }
  function adapt(ring,original,model){
    if(!ring||ring.length<4)return null;
    const old=original.flatMap(r=>G.edges(r.points).map(e=>({e,q:r.quality[e.i]})));
    const quality=G.edges(ring).map(e=>{
      const match=old.find(o=>o.e.axis===e.axis&&o.e.dir===e.dir&&o.e.v===e.v&&o.e.l<=e.l&&o.e.h>=e.h);
      return match?{...match.q}:{coverage:null,residual_mm:null,review:true,manual:true};
    });
    return {name:model.name,id:model.id,points:ring,quality,area_m2:G.round(G.area(ring))};
  }
  function newLabel(rooms){
    for(let j=1;j<999;j++){
      const tag=String(j).padStart(2,'0');
      if(!rooms.some(r=>r.id==='R'+tag||r.name==='Room '+tag))return {id:'R'+tag,name:'Room '+tag};
    }
  }
  function split(rooms,index,k,distance,thickness){
    if(!Number.isFinite(distance)||!(thickness>=.04&&thickness<=.60))return null;
    const r=rooms[index],p=r.points,b=G.bounds(p);
    const start=G.round((k?b.y:b.x)+distance),end=G.round(start+thickness);
    const a=outline([p],k?[]:[start],k?[start]:[],(x,y)=>(k?y:x)<start&&G.inside(p,x,y));
    const c=outline([p],k?[]:[end],k?[end]:[],(x,y)=>(k?y:x)>end&&G.inside(p,x,y));
    const first=adapt(a,[r],r),second=adapt(c,[r],newLabel(rooms));
    if(!first||!second)return null;
    const result=rooms.slice();result[index]=first;result.push(second);
    return G.valid(result)?result:null;
  }
  function joins(rooms,i){
    const result=[];
    for(let j=0;j<rooms.length;j++){
      if(i===j)continue;
      const a=rooms[i],b=rooms[j],choices=[];
      for(const f of G.edges(a.points))for(const e of G.edges(b.points)){
        if(e.axis!==f.axis||e.dir===f.dir)continue;
        const d=(e.v-f.v)*f.dir,l=Math.max(f.l,e.l),h=Math.min(f.h,e.h);
        if(d<.0399||d>.85||h-l<.30)continue;
        const x=Math.min(e.v,f.v),X=Math.max(e.v,f.v);
        choices.push({span:h-l,gap:d,bridge:G.ring(f.axis===0?[x,l,X,h]:[l,x,h,X])});
      }
      if(!choices.length)continue;
      const bridges=choices.map(ch=>ch.bridge);
      const fields=[a.points,b.points,...bridges];
      const ring=outline(fields,[],[],(x,y)=>fields.some(p=>G.inside(p,x,y)));
      const merged=adapt(ring,[a,b],a);if(!merged)continue;
      const rs=rooms.slice();rs[i]=merged;rs.splice(j,1);
      if(G.valid(rs))result.push({neighbor:j,rooms:rs,focus:i-(j<i?1:0)});
    }
    return result;
  }
  function append(rooms,corner,tip){
    const [x,y]=corner,[X,Y]=tip;
    const p=G.ring([Math.min(x,X),Math.min(y,Y),Math.max(x,X),Math.max(y,Y)].map(G.round));
    const r=adapt(p,[],newLabel(rooms));if(!r)return null;
    const rs=rooms.concat(r);if(!G.valid(rs))return null;
    const b=G.bounds(rs.flatMap(t=>t.points));return Math.max(b.w,b.h)<=140?rs:null;
  }
  return {split,joins,append};
})();

