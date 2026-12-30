function fitRooms(cloud,groups,filename,gap) {
  const {n,x,y,z,nx,ny,nz,height,pose,counts,rand}=cloud;
  const median=a=>{a.sort((l,r)=>l-r);const k=a.length>>1;return a.length%2?a[k]:(a[k-1]+a[k])/2;};
  const sample=[[],[]],coords=[x,y];
  for(let i=0;i<n;i++)if(z[i]>.38&&z[i]<height-.20&&Math.abs(nz[i])<.42){
    if(Math.abs(nx[i])>.77)sample[0].push(i);
    else if(Math.abs(ny[i])>.77)sample[1].push(i);
  }
  for(const line of groups.flat()){
    const {a,b,axis:k}=line,j=1-k;
    const dir=(b[j]>a[j])===(k===0)?1:-1;
    const guess=(a[k]+b[k])/2+dir*.035*2.9;
    const lo=Math.min(a[j],b[j]),hi=Math.max(a[j],b[j]),pad=Math.min(.11,(hi-lo)*.1);
    const hist=new Int32Array(96),values=[],along=[];
    for(const i of sample[k]){
      const u=coords[k][i],v=coords[j][i];
      if(Math.abs(u-guess)<.24&&v>lo+pad&&v<hi-pad){
        hist[Math.floor((u-guess+.24)/.005)]++;values.push(u);along.push(v);
      }
    }
    line.v=guess;line.weight=hi-lo;
    if(values.length<12)continue;
    let mode=guess,score=-1;
    for(let q=0;q<96;q++){
      const delta=(q+.5)*.005-.24;
      let val=0;
      for(let t=Math.max(0,q-12);t<=Math.min(95,q+12);t++)val+=hist[t]*Math.exp(-.5*((t-q)/3)**2);
      val*=.12+Math.exp(-.5*(delta/.088)**2);
      if(val>score){score=val;mode=guess+delta;}
    }
    const bins=new Map();
    for(let i=0;i<values.length;i++)if(Math.abs(values[i]-mode)<.062){
      const t=Math.floor((along[i]-lo)/.18);if(!bins.has(t))bins.set(t,[]);
      bins.get(t).push(values[i]);
    }
    const med=Array.from(bins.values()).filter(a=>a.length>=2).map(median);
    if(med.length)line.v=median(med);
  }
  for(let axis=0;axis<=1;axis++){
    const lines=groups.flat().filter(l=>l.axis===axis).sort((a,b)=>a.v-b.v);
    for(let i=0;i<lines.length;){
      let j=i,num=0,den=0;
      while(j<lines.length&&lines[j].v-lines[i].v<=.026){
        const w=Math.max(.01,lines[j].weight);num+=w*lines[j].v;den+=w;j++;
      }
      for(let k=i;k<j;k++)lines[k].v=G.round(num/den);
      i=j;
    }
  }
  const rings=groups.map(group=>group.map(({axis,v},i)=>{
    const prev=group[(i-1+group.length)%group.length].v;
    return axis===0?[v,prev]:[prev,v];
  }));
  const assumed=new Set(),all=rings.flatMap((p,j)=>G.edges(p).map(e=>({...e,j})));
  for(const a of all)for(const b of all){
    if(a.j!==b.j&&a.axis===b.axis&&a.dir===-b.dir&&Math.abs(a.v-b.v)<.040&&Math.min(a.h,b.h)>Math.max(a.l,b.l)){
      assumed.add(a.j+','+a.i);
    }
  }
  for(const a of all)if(assumed.has(a.j+','+a.i))a.a[a.axis]=a.b[a.axis]=G.round(a.v-.040*a.dir);
  function quality(e){
    const cells=Math.max(1,Math.round((e.h-e.l)/.2));
    const spans=Array.from({length:cells},()=>[]),k=e.axis;
    for(const i of sample[k]){
      const t=coords[1-k][i],d=Math.abs(coords[k][i]-e.v);
      if(t>e.l&&t<e.h&&d<.15)spans[Math.min(cells-1,Math.floor((t-e.l)*cells/(e.h-e.l)))].push(d);
    }
    const err=spans.filter(v=>v.length>=3).map(v=>v.sort((a,b)=>a-b)[Math.floor(.35*(v.length-1))]).sort((a,b)=>a-b);
    const res=err.length?G.mm(err[Math.round((err.length-1)*.9)]):null;
    const good=err.filter(t=>t<=.065).length/cells;
    return {coverage:+good.toFixed(2),residual_mm:res,review:res===null||res>50||good<.77};
  }
  const B=G.bounds(rings.flat());
  pose.origin_xy_m=[B.x,B.y];
  const rooms=rings.map((p,j)=>({points:p.map(([a,b])=>[G.round(a-B.x),G.round(b-B.y)]),quality:G.edges(p).map(e=>{
    const q=quality(e);
    if(assumed.has(j+','+e.i)){q.review=true;q.assumed_partition=true;}
    return q;
  })}));
  if(!G.valid(rooms))throw Error('topology');
  rooms.sort((a,b)=>G.center(a.points)[0]-G.center(b.points)[0]);
  rooms.forEach((r,i)=>{const tag=String(i+1).padStart(2,'0');r.id='R'+tag;r.name='Room '+tag;});
  const valid=[];
  for(let i=0;i<n;i++){
    if(x[i]<B.x-.34||x[i]>B.X+.34||y[i]<B.y-.34||y[i]>B.Y+.34||z[i]<-.16||z[i]>height+.12)continue;
    if((z[i]<.12||z[i]>height-.13)&&rand()>.19)continue;
    valid.push(i);
  }
  const count=Math.min(70000,valid.length),step=Math.max(B.w,B.h)<32?.001:.005;
  const view=new DataView(new ArrayBuffer(count*6));
  for(let i=0;i<count;i++){
    const j=i+Math.floor(rand()*(valid.length-i)),k=valid[j];valid[j]=valid[i];
    view.setInt16(i*6,Math.round((x[k]-B.x)/step),true);
    view.setInt16(i*6+2,Math.round((y[k]-B.y)/step),true);
    view.setInt16(i*6+4,Math.round(z[k]/step),true);
  }
  const v=new Uint8Array(view.buffer);
  let raw='';for(let i=0;i<v.length;i+=16384)raw+=String.fromCharCode(...v.subarray(i,i+16384));
  return G.calc({schema:'roomweave/1',file:filename,title:filename.replace(/\.[^.]+$/,''),units:'m',
    source:'local',engine:'browser',pose,settings:{grid_m:.035,exterior_m:.2,gap_m:gap},counts,rooms,
    cloud:{step_m:step,count,xyz_i16le:btoa(raw)}});
}
function startWorker() {
  self.onmessage=event=>{
    const {file,raw,options}=event.data;
    try{
      self.postMessage({stage:'read'});
      const mesh=readMesh(raw,file,options.scale);
      self.postMessage({stage:'align'});
      const points=sampleMesh(mesh,options);
      self.postMessage({stage:'trace'});
      const groups=segmentCloud(points,options.gap);
      self.postMessage({stage:'fit'});
      const result=fitRooms(points,groups,file,options.gap);
      self.postMessage({result});
    }catch(err){self.postMessage({failure:err.message});}
  };
}

