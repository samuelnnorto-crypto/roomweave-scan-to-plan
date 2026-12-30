// Orthographic surface preview and drafting canvas. The export uses the same geometry.
const Painter=(()=>{
  const TAU=Math.PI*2;
  const sans='DM,"Microsoft YaHei",sans-serif',mono='Plex,Consolas,monospace';
  const colors=['#112f3a','#577175','#08786d','#bc6515'];
  function frame(canvas,ratio) {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return null;
    const r=ratio||Math.min(2.5,window.devicePixelRatio||1);
    const cw=Math.round(w*r),ch=Math.round(h*r);
    if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
    const c=canvas.getContext('2d');
    c.setTransform(cw/w,0,0,ch/h,0,0);
    c.clearRect(0,0,w,h);
    return {c,w,h};
  }
  function line(c,a,b,color,width=1){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke();
  }
  function circle(c,x,y,r,fill,stroke,width=1){
    c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=fill;c.fill();
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  }
  function text(c,t,x,y,font,color,align='center',halo=null){
    c.font=font;c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;
    if(halo){c.strokeStyle=halo;c.lineWidth=4;c.lineJoin='round';c.strokeText(t,x,y);}
    c.fillText(t,x,y);
  }
  function unpack(cloud) {
    const str=atob(cloud.xyz_i16le),raw=new Uint8Array(str.length);
    for(let i=0;i<raw.length;i++)raw[i]=str.charCodeAt(i);
    const view=new DataView(raw.buffer),p=new Float32Array(cloud.count*3);
    for(let i=0;i<p.length;i++)p[i]=view.getInt16(2*i,true)*cloud.step_m;
    return p;
  }
  const ramp=Array.from({length:64},(_,i)=>{
    const stops=[[64,115,181],[61,174,212],[53,204,202],[119,229,189],[254,218,135]];
    const v=i/63*4,a=Math.min(3,Math.floor(v)),m=v-a;
    return stops[a].map((n,j)=>Math.round(n*(1-m)+stops[a+1][j]*m));
  });
  function scan(canvas,state) {
    const frameData=frame(canvas);if(!frameData)return;
    const {c,w,h}=frameData,{points:p,base,rot,tilt,clip,sourceZoom}=state;
    const C=Math.cos(rot),S=Math.sin(rot),V=Math.sin(tilt),Z=Math.cos(tilt);
    const span=Math.abs(C)*base.w+Math.abs(S)*base.h;
    const depth=Math.abs(S)*base.w+Math.abs(C)*base.h;
    const height=state.doc.pose.height_m;
    const k=Math.min((w-56)/(span+.54),(h-61)/(depth*V+height*.88*Z+.54))*sourceZoom;
    const X=w*.492,Y=h*.52+height*.35*Z*k;
    function project(x,y,z=0) {
      const a=x-base.cx,b=y-base.cy;
      return [X+(C*a+S*b)*k,Y+(S*a*V-C*b*V-z*Z)*k];
    }
    const q=Math.max(8,Math.ceil(Math.hypot(w,h)/(k*Math.max(.26,V))));
    const spacing=k<21?2:k>107?.5:1;
    for(let i=-q;i<=q;i++){
      const u=base.cx+i*spacing,v=base.cy+i*spacing;
      const ink=i%5===0?'#51839434':'#5c8da022';
      line(c,project(u,base.cy-q*spacing),project(u,base.cy+q*spacing),ink,.7);
      line(c,project(base.cx-q*spacing,v),project(base.cx+q*spacing,v),ink,.7);
    }
    // Draw samples in elevation buckets. Sparse low returns remain visible through walls.
    const bins=Array.from({length:64},()=>[]);
    for(let i=0;i<p.length;i+=3){
      const z=p[i+2];
      if(z>clip||z<-.14)continue;
      const dx=p[i]-base.cx,dy=p[i+1]-base.cy;
      const x=X+(C*dx+S*dy)*k,y=Y+(S*dx*V-C*dy*V-z*Z)*k;
      if(x<0||x>w||y<0||y>h)continue;
      const b=G.clamp(Math.floor(63*z/height),0,63);
      bins[b].push(x,y);
    }
    const dot=G.clamp(.82+k*.008,.94,2.45);
    for(let i=0;i<bins.length;i++){
      const a=bins[i],rampIdx=Math.min(63,Math.round(i*1.1));
      c.fillStyle='rgba('+ramp[rampIdx].join(',')+','+(i<3?.45:i>58?.53:.77)+')';
      for(let j=0;j<a.length;j+=2)c.fillRect(a[j]-.4,a[j+1]-.4,dot,dot);
    }
    // Local axes, independent of compass north.
    const x=35,y=h-33;
    for(const [dx,dy,label,ink] of [[C,S*V,'X','#f1af79'],[S,-C*V,'Y','#68ddbd'],[0,-Z,'Z','#84bcee']]){
      if(Math.abs(dx)+Math.abs(dy)<.15)continue;
      line(c,[x,y],[x+dx*17,y+dy*17],ink,1.5);
      text(c,label,x+dx*25,y+dy*25,'10px '+mono,ink);
    }
    circle(c,x,y,2.2,'#cfedf2');
  }
  function polygon(c,p,P,fill) {
    c.beginPath();p.forEach((v,i)=>{const a=P(...v);if(i)c.lineTo(...a);else c.moveTo(...a);});
    c.closePath();c.fillStyle=fill;c.fill();
  }
  function plan(C,state,exporting=false) {
    const {c,w,h}=C,doc=state.doc,Tk=state.zoom;
    const compact=w<490&& !exporting;
    const B=G.bounds(doc.walls.flat()),fitB=exporting?B:state.original;
    const fit=Math.min((w-(compact?72:112))/fitB.w,(h-(compact?81:98))/fitB.h);
    const k=Math.max(1,fit*(exporting?1:Tk));
    const xx=w*.5+(compact?8:13)+(exporting?0:state.panX),yy=h*.5+8+(exporting?0:state.panY);
    const P=(x,y)=>[xx+(x-fitB.cx)*k,yy-(y-fitB.cy)*k];
    const R=(u,v)=>[(u-xx)/k+fitB.cx,(yy-v)/k+fitB.cy];
    const [left,bottom]=P(B.x,B.y),[right,top]=P(B.X,B.Y);
    c.fillStyle='#fcfdfc';c.fillRect(0,0,w,h);
    const step=k<16?2:k>160?.2:k>68?.25:.5;
    const start=R(0,h),end=R(w,0);
    for(let a=Math.floor(start[0]/step);a<=Math.ceil(end[0]/step);a++){
      const x=P(a*step,0)[0];line(c,[x,0],[x,h],a%4?'#edf1ef':'#e2eae7',.8);
    }
    for(let a=Math.floor(start[1]/step);a<=Math.ceil(end[1]/step);a++){
      const y=P(0,a*step)[1];line(c,[0,y],[w,y],a%4?'#edf1ef':'#e2eae7',.8);
    }
    const selected=state.room;
    doc.rooms.forEach((r,i)=>polygon(c,r.points,P,i===selected&&!exporting?'#d4eee7dd':'#f0f6f3ce'));
    if(state.overlay&&!exporting){
      const p=state.points,height=doc.pose.height_m;
      c.fillStyle='#356d7444';
      for(let i=0;i<p.length;i+=3){
        if(p[i+2]<.2||p[i+2]>height-.18)continue;
        const u=xx+(p[i]-fitB.cx)*k,v=yy-(p[i+1]-fitB.cy)*k;
        c.fillRect(u-.4,v-.4,1,1);
      }
    }
    for(const q of doc.walls){
      const a=P(...q[0]),b=P(...q[2]);
      c.fillStyle='#193742';c.fillRect(a[0]-.1,b[1]-.1,b[0]-a[0]+.2,a[1]-b[1]+.2);
    }
    function label(u,v,value,isSide=false) {
      c.save();c.translate(u,v);
      if(isSide)c.rotate(-Math.PI*.5);
      const font=(exporting?15:compact?10:11)+'px '+mono;
      c.font=font;
      const width=c.measureText(value).width;
      c.fillStyle='#fcfdfc';c.fillRect(-width/2-5,-9,width+10,18);
      text(c,value,0,0,font,colors[1]);c.restore();
    }
    const yD=top-(compact?19:25),xD=left-(compact?18:26);
    const ink='#819892';
    line(c,[left,yD],[right,yD],ink,.9);line(c,[xD,top],[xD,bottom],ink,.9);
    for(const x of [left,right]){
      line(c,[x,yD-6],[x,top-4],ink,.85);
      line(c,[x-3.7,yD+3.7],[x+3.7,yD-3.7],ink,1.35);
    }
    for(const y of [top,bottom]){
      line(c,[xD-6,y],[left-4,y],ink,.85);
      line(c,[xD-3.7,y+3.7],[xD+3.7,y-3.7],ink,1.35);
    }
    label((left+right)*.5,yD,B.w.toFixed(3)+' m');
    label(xD,(top+bottom)*.5,B.h.toFixed(3)+' m',true);
    doc.rooms.forEach((r,i)=>{
      const p=r.points,bc=G.bounds(p),small=Math.min(bc.h,bc.w)*k;
      const anchor=G.center(p),[x,y]=P(...anchor);
      const distance=G.edges(p).reduce((d,e)=>Math.min(d,G.distance(e,...anchor)),Infinity)*k;
      const tight=small<(compact?42:51)||distance<26||bc.w*k<63;
      const active=i===selected&&!exporting;
      let name=roomName(r);
      const fs=G.clamp(Math.floor(k*.32),compact?10:12,exporting?21:compact?13:16);
      const font='650 '+fs+'px '+sans;
      c.font=font;const max=Math.min(bc.w*k*.90,Math.max(60,w*.42));
      if(c.measureText(name).width>max||tight&&doc.rooms.length>4&&r.name==='Room '+r.id.slice(1)){
        if(r.name==='Room '+r.id.slice(1)||tight)name=r.id;
        else {while(name.length>1&&c.measureText(name+'…').width>max)name=name.slice(0,-1);name+='…';}
      }
      const halo=state.overlay&&!exporting?(active?'#d6efe9':'#f1f7f4'):null;
      const sel=G.edge(doc.rooms[selected].points,state.face),handle=P((sel.a[0]+sel.b[0])*.5,(sel.a[1]+sel.b[1])*.5);
      const nearHandle=!exporting&&Math.abs(x-handle[0])<c.measureText(name).width/2+10&&Math.abs(y-handle[1])<17;
      if(small>15&&!nearHandle&&distance>8)text(c,name,x,y-(tight?0:fs*.67),font,active?'#075c54':colors[0],'center',halo);
      if(!tight&&bc.w*k>48&&!nearHandle){
        const size=Math.min(fs-1,Math.max(10,Math.floor(bc.w*k/6.6)));
        text(c,G.area(p).toFixed(2)+' m²',x,y+fs*.84,size+'px '+mono,active?'#077266':colors[1],'center',halo);
      }
    });
    doc.rooms.forEach((r,i)=>{
      G.edges(r.points).forEach((e,j)=>{
        if(!r.quality[j]?.review)return;
        const a=P(...e.a),b=P(...e.b);
        line(c,a,b,'#eb962e',exporting?4:2.8);
      });
    });
    if(!exporting){
      const r=doc.rooms[selected],e=G.edge(r.points,state.face);
      const a=P(...e.a),b=P(...e.b),x=(a[0]+b[0])*.5,y=(a[1]+b[1])*.5;
      const key=r.quality[state.face]?.review?'#b35b07':'#087d70';
      line(c,a,b,key,3.3);
      for(const v of [a,b])circle(c,...v,3.8,'#fff',key,1.8);
      if(Math.hypot(b[0]-a[0],b[1]-a[1])>27){
        c.save();c.translate(x,y);if(e.axis===1)c.rotate(Math.PI*.5);
        circle(c,0,0,9.5,key,'#fff',1.5);
        for(const s of [-1,1]){
          line(c,[s*2,-3],[s*5,0],'#fff',1.4);
          line(c,[s*5,0],[s*2,3],'#fff',1.4);
        }
        c.restore();
      }
      if(state.hover&&!(state.hover.room===selected&&state.hover.face===state.face)){
        const h=G.edge(doc.rooms[state.hover.room].points,state.hover.face);
        line(c,P(...h.a),P(...h.b),'#079989',3);
      }
      state.view={P,R,k};
    }
  }
  function drawPlan(canvas,state){
    const f=frame(canvas);if(f)plan(f,state);
  }
  function renderDownload(state){
    const canvas=document.createElement('canvas');canvas.width=2400;canvas.height=1800;
    const c=canvas.getContext('2d');c.scale(2,2);c.fillStyle='white';c.fillRect(0,0,1200,900);
    const title=lang&&state.doc.zh?state.doc.zh:state.doc.title;
    text(c,'ROOMWEAVE    /    '+T('plan').toUpperCase(),38,30,'600 13px '+sans,colors[2],'left');
    text(c,String(title).slice(0,40),38,64,'650 27px '+sans,colors[0],'left');
    text(c,state.doc.rooms.length+' '+T('rooms')+'   /   '+state.doc.area_m2.toFixed(2)+' m²',1162,64,'600 20px '+sans,colors[0],'right');
    c.save();c.translate(0,102);c.beginPath();c.rect(0,0,1200,685);c.clip();
    plan({c,w:1200,h:685},state,true);c.restore();
    const flags=state.doc.rooms.flatMap(r=>r.quality).filter(q=>q.review).length;
    text(c,T('extent')+'   /   '+T('thickness')+' '+G.mm(state.doc.settings.exterior_m)+' mm',38,815,'500 15px '+sans,colors[1],'left');
    text(c,flags+' '+T('check'),1162,815,'600 15px '+sans,flags?colors[3]:colors[2],'right');
    text(c,T('localNote'),38,848,'500 14px '+sans,colors[1],'left');
    if(state.doc.credit)text(c,state.doc.credit+' '+state.doc.doi,38,877,'12px '+sans,colors[1],'left');
    return canvas;
  }
  return {scan,plan:drawPlan,unpack,renderDownload};
})();

