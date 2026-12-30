// Collapse nine elevation bands to directional barriers and enclosed floor patches.
function segmentCloud(cloud,gap) {
  const {n,x,y,z,nx,ny,nz,left,bottom,right,top,height}=cloud;
  const s=.035,pad=gap+1,ox=Math.floor(left/s)*s-pad,oy=Math.floor(bottom/s)*s-pad;
  const w=Math.ceil((right-ox+pad)/s)+1,h=Math.ceil((top-oy+pad)/s)+1,N=w*h;
  if(N>2400000)throw Error('large');
  const blank=()=>new Uint8Array(N),hits=[new Uint16Array(N),new Uint16Array(N)];
  const slabs=blank(),counts=new Uint8Array(512);
  for(let i=1;i<counts.length;i++)counts[i]=counts[i>>1]+(i&1);
  let slabCount=0;
  for(let j=0;j<n;j++){
    const k=Math.floor((x[j]-ox)/s)+Math.floor((y[j]-oy)/s)*w;
    if((Math.abs(z[j])<.16||Math.abs(z[j]-height)<.16)&&Math.abs(nz[j])>.76){slabs[k]=1;slabCount++;}
    if(z[j]<=.32||z[j]>=height-.23||Math.abs(nz[j])>=.42)continue;
    const axis=Math.abs(nx[j])>.77?0:Math.abs(ny[j])>.77?1:-1;
    if(axis!==-1)hits[axis][k]|=1<<Math.floor(9*(z[j]-.32)/(height-.55));
  }
  // Sliding binary kernels, with constant zero outside the field.
  function pass(A,axis,r,all){
    const out=blank(),d=axis===0?1:w,L=axis===0?w:h,rows=axis===0?h:w;
    for(let k=0;k<rows;k++){
      let start=axis===0?k*w:k,t=0;
      for(let i=0;i<r;i++)t+=A[start+i*d];
      for(let i=0;i<L;i++){
        if(i+r<L)t+=A[start+(i+r)*d];
        if(i-r>0)t-=A[start+(i-r-1)*d];
        out[start+i*d]=all?t===2*r+1:t>0;
      }
    }
    return out;
  }
  const close=(A,axis,r)=>pass(pass(A,axis,r,false),axis,r,true);
  const open=(A,axis,r)=>pass(pass(A,axis,r,true),axis,r,false);
  const block=(A,r,b)=>pass(pass(A,0,r,b),1,r,b);
  const roof=block(slabs,3,false),queue=new Int32Array(N);
  function groups(A,which,callback) {
    const seen=blank();
    for(let k=0;k<N;k++){
      if(seen[k]||A[k]!==which)continue;
      let head=0,end=0;
      queue[end++]=k;seen[k]=1;
      while(head<end) {
        const i=queue[head++],col=i%w;
        function add(j){if(!seen[j]&&A[j]===which){seen[j]=1;queue[end++]=j;}}
        if(col>0)add(i-1);if(col<w-1)add(i+1);if(i>=w)add(i-w);if(i<N-w)add(i+w);
      }
      if(k!==0&&end*s*s>=1.6)callback(queue.slice(0,end));
    }
  }
  function find(upper){
    let barrier=blank();
    for(let ax=0;ax<2;ax++){
      const hit=hits[ax],m=blank(),dir=1-ax;
      for(let i=w+1;i<N-w-1;i++){
        const bits=hit[i-w-1]|hit[i-w]|hit[i-w+1]|hit[i-1]|hit[i]|hit[i+1]|hit[i+w-1]|hit[i+w]|hit[i+w+1];
        m[i]=upper ? ((counts[bits]>=3&&!!(bits&384))||(counts[bits]>=2&&!!(hit[i]&384))):
                     (counts[bits]>=4||(counts[bits]>=2&&!!(hit[i]&448)));
      }
      const wall=close(open(close(m,dir,4),dir,3),dir,Math.round((gap/s-1)/2));
      for(let i=0;i<N;i++)barrier[i]|=wall[i];
    }
    barrier=block(block(block(barrier,2,false),2,true),1,false);
    const raw=[];
    groups(barrier,0,pix=>{
      let supported=0;
      for(const k of pix)supported+=roof[k];
      if(slabCount<5000||supported>.2*pix.length)raw.push(pix);
    });
    if(raw.length>60)throw Error('large');
    const result=[];
    for(const pixels of raw){
      const A=blank();for(const v of pixels)A[v]=1;
      // Fill islands enclosed by the room. Exterior is flood-filled from the margin.
      let head=0,end=1;queue[0]=0;A[0]=2;
      function add(i){if(!A[i]){A[i]=2;queue[end++]=i;}}
      while(head<end){
        const k=queue[head++];
        if(k>=w)add(k-w);if(k<N-w)add(k+w);if(k%w)add(k-1);if(k%w!==w-1)add(k+1);
      }
      for(let i=0;i<N;i++)A[i]=A[i]!==2;
      const good=block(block(block(block(A,6,true),6,false),6,false),6,true);
      groups(good,1,pix=>result.push(pix));
    }
    return result;
  }
  const high=find(true),low=find(false);
  const label=new Uint16Array(N);
  low.forEach((f,i)=>{for(const k of f)label[k]=i+1;});
  const selected=[];
  for(const a of high){
    const overlap=new Uint32Array(low.length+1);
    for(const k of a)overlap[label[k]]++;
    // Several independent enclosed patches below a continuous upper opening.
    const split=low.filter((b,i)=>overlap[i+1]>.58*b.length);
    if(split.length>=2&&split.reduce((s,x)=>s+x.length,0)>.68*a.length)continue;
    selected.push(a);
  }
  for(const b of low){
    const idx=label[b[0]];
    let use=true;
    for(const a of selected){
      let common=0;
      for(const k of a)if(label[k]===idx)common++;
      if(common>.20*Math.min(a.length,b.length)){use=false;break;}
    }
    if(use)selected.push(b);
  }
  if(!selected.length)throw Error('empty');
  function simplify(v,tol){
    if(v.length<=2)return v;
    let far=0,k=0;
    const a=v[0],b=v[v.length-1],dx=b[0]-a[0],dy=b[1]-a[1],q=dx*dx+dy*dy;
    for(let j=1;j<v.length-1;j++){
      const u=v[j][0]-a[0],w=v[j][1]-a[1],t=q?Math.min(1,Math.max(0,(u*dx+w*dy)/q)):0;
      const d=(u-t*dx)**2+(w-t*dy)**2;
      if(d>far){far=d;k=j;}
    }
    if(far<=tol*tol)return [a,b];
    return [...simplify(v.slice(0,k+1),tol).slice(0,-1),...simplify(v.slice(k),tol)];
  }
  return selected.map(pixels=>{
    const A=blank();for(const k of pixels)A[k]=1;
    const next=new Map(),P=w+1;
    for(const k of pixels){
      const u=k%w+Math.floor(k/w)*P;
      if(!A[k-w])next.set(u,u+1);
      if(!A[k+1])next.set(u+1,u+P+1);
      if(!A[k+w])next.set(u+P+1,u+P);
      if(!A[k-1])next.set(u+P,u);
    }
    const start=next.keys().next().value,v=[];
    for(let cur=start;cur!==undefined&&v.length<=next.size;){
      v.push([ox+(cur%P)*s,oy+Math.floor(cur/P)*s]);
      cur=next.get(cur);if(cur===start)break;
    }
    const path=simplify(v.concat([v[0]]),.20);
    const lines=[];
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],axis=Math.abs(b[1]-a[1])>Math.abs(b[0]-a[0])?0:1;
      if(lines.length&&lines[lines.length-1].axis===axis)lines[lines.length-1].b=b;
      else lines.push({axis,a,b});
    }
    if(lines.length>1&&lines[0].axis===lines[lines.length-1].axis)lines[0].a=lines.pop().a;
    if(lines.length<4||lines.length>128)throw Error('topology');
    return lines;
  });
}
