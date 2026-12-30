// Reproducible surface sampling by triangle area. All coordinates become metres.
function sampleMesh(mesh,axes) {
  const {v,f,nf,nv}=mesh, n=345000;
  let seed=21609;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed+.5)/4294967296;}
  const len=new Float64Array(nf),nn=new Float32Array(3*nf);
  let total=0;
  for(let i=0;i<nf;i++){
    const a=f[i*3]*3,b=f[i*3+1]*3,c=f[i*3+2]*3;
    const u=v[b]-v[a],w=v[b+1]-v[a+1],t=v[b+2]-v[a+2];
    const U=v[c]-v[a],W=v[c+1]-v[a+1],T=v[c+2]-v[a+2];
    const x=w*T-t*W,y=t*U-u*T,z=u*W-w*U;
    const d=Math.sqrt(x*x+y*y+z*z);
    if(d>1e-10){nn[i*3]=x/d;nn[i*3+1]=y/d;nn[i*3+2]=z/d;total+=d/2;}
    len[i]=total;
  }
  if(!(total>3&&total<300000))throw Error('scale');
  const points=Array.from({length:3},()=>new Float64Array(n));
  const normals=Array.from({length:3},()=>new Float32Array(n));
  for(let j=0;j<n;j++){
    let lo=0,hi=nf-1;
    const s=rand()*total;
    while(lo<hi){const m=(lo+hi)>>1;if(len[m]<s)lo=m+1;else hi=m;}
    const a=f[lo*3]*3,b=f[lo*3+1]*3,c=f[lo*3+2]*3;
    const u=Math.sqrt(rand()),t=rand();
    for(let k=0;k<3;k++){
      points[k][j]=(1-u)*v[a+k]+u*((1-t)*v[b+k]+t*v[c+k]);
      normals[k][j]=nn[lo*3+k];
    }
  }
  const percentile=(P,q)=>P[Math.floor((P.length-1)*q)];
  const dims=points.map(p=>{
    const a=p.slice().sort();if(a[a.length-1]-a[0]>140)throw Error('scale');
    return [.01,.02,.98,.99].map(x=>percentile(a,x));
  });
  let axis='xyz'.indexOf(axes.up);
  if(axis<0){
    const scores=dims.map(([a,b,c,d],k)=>{
      const sp=d-a,delta=Math.min(.22,sp*.09);if(sp<1.65)return 0;
      let count=0;
      for(let j=0;j<n;j++)if(Math.abs(normals[k][j])>.95&&(points[k][j]<b+delta||points[k][j]>c-delta))count++;
      return count/(Math.max(2.2,sp)**.8);
    });
    axis=scores.indexOf(Math.max(...scores));
  }
  const perm=[[1,2,0],[0,2,1],[0,1,2]][axis];
  const [x,y,z]=perm.map(i=>points[i]),[nx,ny,nz]=perm.map(i=>normals[i]);
  if(axis===1)for(let i=0;i<n;i++){y[i]*=-1;ny[i]*=-1;}
  const low=dims[axis][0],high=dims[axis][3],rise=high-low;
  if(rise<1.65||rise>8)throw Error('scale');
  function level(a,b,def){
    const hist=new Uint32Array(Math.max(5,Math.round((b-a)/.05)));
    let count=0;
    for(let i=0;i<n;i++)if(Math.abs(nz[i])>.72&&z[i]>a&&z[i]<b){
      hist[Math.floor((z[i]-a)/(b-a)*hist.length)]++;count++;
    }
    if(count<n*.01)return def;
    const mode=a+hist.indexOf(Math.max(...hist))*(b-a)/hist.length+.025;
    const near=[];
    for(let i=0;i<n;i++)if(Math.abs(nz[i])>.72&&Math.abs(z[i]-mode)<.10)near.push(z[i]);
    near.sort((a,b)=>a-b);return percentile(near,.5);
  }
  const base=level(low-.32,low+rise*.19,low),height=level(high-rise*.19,high+.32,high)-base;
  if(height<1.65||height>8)throw Error('scale');
  let a=0,b=0;
  const sides=[],angles=[];
  for(let i=0;i<n;i++){
    z[i]-=base;
    if(Math.abs(nz[i])<.25&&z[i]>.36&&z[i]<height-.18){
      const ang=Math.atan2(ny[i],nx[i]);a+=Math.cos(4*ang);b+=Math.sin(4*ang);
      angles.push(ang);sides.push(i);
    }
  }
  const strength=Math.hypot(a,b)/sides.length;
  if(sides.length<500||strength<.22)throw Error('axes');
  let yaw=Math.atan2(b,a)/4;
  const diff=[];
  for(const t of angles){
    const v=Math.atan2(Math.sin(4*(t-yaw)),Math.cos(4*(t-yaw)))/4;
    if(Math.abs(v)<Math.PI/15)diff.push(v);
  }
  diff.sort((u,v)=>u-v);yaw+=percentile(diff,.5);
  if(strength<.90){
    let best=-1,angle=yaw;
    const sub=sides.filter((_,i)=>i%Math.max(1,Math.floor(sides.length/40000))===0);
    const h=new Float64Array(8804),values=new Float64Array(sub.length);
    for(let q=-40;q<=40;q++){
      const t=yaw+q*Math.PI/1800,C=Math.cos(t),S=Math.sin(t);let score=0;
      for(let ax=0;ax<2;ax++){
        let lo=Infinity;
        for(let j=0;j<sub.length;j++){
          const i=sub[j],d=ax===0?C*x[i]+S*y[i]:C*y[i]-S*x[i];lo=Math.min(lo,d);values[j]=d;
        }
        h.fill(0);
        for(let j=0;j<values.length;j++){
          const pos=(values[j]-lo)/.045,k=Math.floor(pos);
          h[k]+=1-pos+k;h[k+1]+=pos-k;
        }
        for(let j=0;j<h.length;j++)score+=h[j]*h[j];
      }
      if(score>best){best=score;angle=t;}
    }
    yaw=angle;
  }
  const C=Math.cos(yaw),S=Math.sin(yaw);
  let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity;
  for(let i=0;i<n;i++){
    let a=x[i],b=y[i];x[i]=C*a+S*b;y[i]=C*b-S*a;
    a=nx[i];b=ny[i];nx[i]=C*a+S*b;ny[i]=C*b-S*a;
    left=Math.min(left,x[i]);right=Math.max(right,x[i]);bottom=Math.min(bottom,y[i]);top=Math.max(top,y[i]);
  }
  return {x,y,z,nx,ny,nz,n,left,bottom,right,top,height,rand,
    counts:{vertices:nv,triangles:nf,samples:n},
    pose:{up:'xyz'[axis],floor_m:+base.toFixed(5),height_m:+height.toFixed(4),yaw_deg:+(yaw*180/Math.PI).toFixed(6),
      direction_strength:+strength.toFixed(3),source_to_m:axes.scale}};
}
