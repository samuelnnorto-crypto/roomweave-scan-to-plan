'use strict';
const $=id=>document.getElementById(id);
const all=q=>Array.from(document.querySelectorAll(q));
const copy=o=>JSON.parse(JSON.stringify(o));
const ex=window.EXAMPLES;
const state={doc:null,room:0,face:0,history:[],future:[],hover:null,panX:0,panY:0,zoom:1,overlay:true};
let toastTimer,changing=null,chosenFile=null,task=null,runToken=0,pendingFrame=0;
function toast(msg){
  clearTimeout(toastTimer);$('toast').hidden=false;$('toast').textContent=msg;
  toastTimer=setTimeout(()=>$('toast').hidden=true,3100);
}
function hideMenus(){
  $('examples').hidden=$('saveOptions').hidden=true;
  $('example').setAttribute('aria-expanded','false');$('more').setAttribute('aria-expanded','false');
}
function popMenu(menuId,id) {
  const isHidden=$(menuId).hidden;hideMenus();
  if(isHidden){$(menuId).hidden=false;$(id).setAttribute('aria-expanded','true');}
}
function geometry(){
  return JSON.stringify({rooms:state.doc.rooms,settings:state.doc.settings});
}
function snapshot() {
  return {content:geometry(),room:state.room,face:state.face};
}
function remember(previous) {
  if(previous.content===geometry())return;
  state.history.push(previous);if(state.history.length>80)state.history.shift();
  state.future=[];refresh();
}
function restore(snap) {
  const data=JSON.parse(snap.content);
  state.doc.rooms=data.rooms;state.doc.settings=data.settings;
  state.room=snap.room;state.face=snap.face;state.hover=null;
  G.calc(state.doc);refresh();
}
function undo(back=true){
  const from=back?state.history:state.future,to=back?state.future:state.history;
  if(!from.length)return;
  to.push(snapshot());restore(from.pop());
}
function maybeChange(action,reset=false) {
  if(geometry()===state.saved||!state.doc){action();return;}
  changing=action;$('changeBox').showModal();
}
function projectName(doc){return lang&&doc.zh?doc.zh:doc.title||doc.file;}
function drawAll(){if(!state.doc)return;Painter.scan($('source'),state);Painter.plan($('drawing'),state);}
function repaint(){if(!pendingFrame)pendingFrame=requestAnimationFrame(()=>{pendingFrame=0;drawAll();});}
function setCut(val){
  state.clip=G.clamp(val,.2,+$('clip').max);$('clip').value=state.clip;
  $('clipVal').textContent=state.clip.toFixed(2)+' m';
  $('clip').style.setProperty('--pct',(100*(state.clip-.2)/(+$('clip').max-.2))+'%');repaint();
}
function sourceHome(top=false){
  state.rot=top?0:.48;state.tilt=top?Math.PI/2:.735;state.sourceZoom=1;
  viewStatus();repaint();
}
function viewStatus(){
  const top=state.tilt>1.569;
  for(const [btn,on] of [['topView',top],['orbit',!top]]){
    $(btn).classList.toggle('active',on);$(btn).setAttribute('aria-pressed',String(on));
  }
}
function fitPlan(){
  state.zoom=1;state.panX=state.panY=0;
  state.original=G.bounds(state.doc.walls.flat());
  $('zoom').textContent='100%';repaint();
}
function showTab(which){
  $('workspace').dataset.show=which;
  for(const tab of ['scan','plan']){
    $('tab'+tab).classList.toggle('active',which===tab);
    $('tab'+tab).setAttribute('aria-pressed',String(which===tab));
  }
  repaint();
}
function chooseStart(r){
  const es=G.edges(r.points);
  const good=es.filter(e=>!r.quality[e.i]?.review);
  const choices=(good.length?good:es).sort((a,b)=>(b.h-b.l)-(a.h-a.l));
  return choices[0].i;
}
function loadProject(input){
  const doc=copy(input);G.calc(doc);
  state.doc=doc;state.room=0;state.face=chooseStart(doc.rooms[0]);state.hover=null;
  state.history=[];state.future=[];state.saved=geometry();state.origin=snapshot();
  state.points=Painter.unpack(doc.cloud);state.base=G.bounds(doc.rooms.flatMap(r=>r.points));
  state.overlay=$('overlay').checked=true;
  $('clip').max=(doc.pose.height_m+.06).toFixed(2);
  $('high').textContent=doc.pose.height_m.toFixed(2)+' m';
  sourceHome(false);fitPlan();setCut(Math.round(doc.pose.height_m*.79*100)/100);
  refresh();updateExamples();showTab('plan');drawAll();
}
function warnings(){
  const w=[];
  state.doc.rooms.forEach((r,i)=>r.quality.forEach((q,j)=>{if(q.review)w.push({room:i,face:j});}));
  return w;
}
function updateHeader(){
  const doc=state.doc,source=doc.source;
  $('projectName').textContent=projectName(doc);
  $('kind').textContent=T(source);$('kind').className='kind '+(source==='test'?'synth':source==='study'?'study':'');
  const digits=n=>Number(n).toLocaleString('en-US');
  $('projectSource').textContent=doc.file+'  ·  '+digits(doc.counts.triangles)+' '+T('triangles');
  $('scanMeta').textContent=digits(doc.cloud.count)+' '+T('samples');
  $('count').textContent=doc.rooms.length;
  $('area').textContent=doc.area_m2.toFixed(2)+' ';
  const m=document.createElement('small');m.textContent='m²';$('area').append(m);
  const total=warnings().length;
  $('reviewCount').textContent=total;$('checks').disabled=total===0;
  $('undo').disabled=!state.history.length;$('redo').disabled=!state.future.length;
  $('reset').disabled=geometry()===state.origin.content;
  const footer=$('credit');footer.replaceChildren();
  if(doc.source==='real'||doc.source==='study'){
    const ref=document.createElement('a');ref.target='_blank';ref.rel='noopener noreferrer';
    const license=document.createElement('a');license.target='_blank';license.rel='noopener noreferrer';
    license.href='https://creativecommons.org/licenses/by/4.0/';license.textContent='CC BY 4.0';
    const real=doc.source==='real';
    ref.href='https://doi.org/10.5281/zenodo.'+(real?'6665294':'24345251');
    ref.textContent=real?'D. Hagmann · ARDIG':'A. Fernández Copóns et al.';
    footer.append(T('derived')+' ',ref,'  /  ',license,'  ·  ',real?T('lost'):T('reference')+' '+doc.reference_count+'. '+T('studyNote'));
  }else footer.textContent=source==='test'?T('testNote'):T('localNote');
}
function inspect(){
  const r=state.doc.rooms[state.room],j=state.face;
  $('room').replaceChildren(...state.doc.rooms.map((q,i)=>new Option(roomName(q),i)));
  $('room').value=state.room;
  $('face').replaceChildren(...G.edges(r.points).map((e,i)=>{
    const label=T(e.axis===0?(e.dir>0?'right':'left'):(e.dir>0?'north':'south'));
    return new Option((r.quality[i].review?'• ':'')+label+'  '+(i+1).toString().padStart(2,'0'),i);
  }));
  $('face').value=j;
  const span=G.across(r.points,j);
  $('dimension').value=Number.isFinite(span)?span.toFixed(3):'';
  $('thickness').value=G.mm(state.doc.settings.exterior_m);
  const status=r.quality[j];
  $('flag').hidden=!(status.review||status.moved);
  let msg=status.manual?T('manual'):status.assumed_partition?T('assumed'):status.review?T('weak'):'';
  if(status.review&&Number.isFinite(status.coverage))msg+='  '+T('support')+' '+Math.round(status.coverage*100)+'%.';
  if(status.moved)msg+='  '+T('changed');
  $('flagText').textContent=msg.trim();
}
function refresh(){updateHeader();inspect();repaint();}
function updateExamples(){
  const node=$('examples');node.replaceChildren();
  ex.forEach((d,i)=>{
    const b=document.createElement('button');b.dataset.ex=i;
    const B=G.bounds(d.walls.flat());
    const padding=B.w*.045;
    const box=[B.x-padding,-B.Y-padding,B.w+2*padding,B.h+2*padding].join(' ');
    const thumb='<svg viewBox="'+box+'" aria-hidden="true">'+d.rooms.map(r=>'<polygon stroke="#1d6560" fill="#d0e8df" stroke-width=".15" points="'+r.points.map(p=>[p[0],-p[1]].join(',')).join(' ')+'"/>').join('')+'</svg>';
    b.innerHTML=thumb;
    const line=document.createElement('span');line.textContent=projectName(d);
    const info=document.createElement('small');info.textContent=T(d.source)+' · '+d.rooms.length+' '+T('rooms');
    line.append(info);b.append(line);
    if(d.key===state.doc.key){b.className='selected';b.insertAdjacentHTML('beforeend',icon('done'));}
    b.onclick=()=>{hideMenus();if(d.key!==state.doc.key)maybeChange(()=>loadProject(d));};node.append(b);
  });
}
function localize() {
  document.documentElement.lang=lang?'zh-CN':'en';$('lang').textContent=lang?'EN':'中文';
  $('lang').setAttribute('aria-label',lang?'English':'中文');
  document.title='Roomweave · '+T('sub');
  all('[data-i]').forEach(el=>el.textContent=T(el.dataset.i));
  all('[data-title]').forEach(el=>{el.title=T(el.dataset.title);el.setAttribute('aria-label',el.title);});
  all('[data-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.icon);});
  $('guideText').replaceChildren();
  for(const v of handbook){
    const h=document.createElement('b'),p=document.createElement('p');
    h.textContent=v[lang];p.textContent=v[lang+2];$('guideText').append(h,p);
  }
  if(state.doc){updateExamples();refresh();}
}
function selectEdge(room,face,focus=false) {
  state.room=room;state.face=face;state.hover=null;
  showTab('plan');inspect();Painter.plan($('drawing'),state);
  if(focus&&state.view){
    const e=G.edge(state.doc.rooms[room].points,face),v=state.view;
    const [u,w]=v.P((e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2);
    const width=$('drawing').clientWidth,height=$('drawing').clientHeight;
    if(u<30||u>width-30||w<30||w>height-30){
      state.panX+=width/2-u;state.panY+=height/2-w;
    }
  }
  repaint();
}
function changeFace(v){
  const r=state.doc.rooms[state.room],j=state.face,e=G.edge(r.points,j),old=e.v;
  v=G.round(v);
  if(!Number.isFinite(v))return false;
  if(Math.abs(v-old)<.00001)return true;
  e.a[e.axis]=e.b[e.axis]=v;
  if(!G.valid(state.doc.rooms)){e.a[e.axis]=e.b[e.axis]=old;return false;}
  const orig=JSON.parse(state.origin.content).rooms.find(v=>v.id===r.id);
  const newRing=!orig||orig.points.length!==r.points.length;
  for(let i of [j,(j+1)%r.points.length,(j+r.points.length-1)%r.points.length]){
    const pair=ring=>[ring.points[i],ring.points[(i+1)%ring.points.length]];
    if(newRing||JSON.stringify(pair(r))!==JSON.stringify(pair(orig)))r.quality[i].moved=true;
    else if(orig.quality[i]?.moved)r.quality[i].moved=true;
    else delete r.quality[i].moved;
  }
  G.calc(state.doc);
  return true;
}
function nudge(delta) {
  if(!Number.isFinite(delta)){toast(T('invalid'));inspect();return;}
  const prev=snapshot(),e=G.edge(state.doc.rooms[state.room].points,state.face);
  if(!changeFace(e.v+e.dir*delta)){toast(T('bad'));inspect();return;}
  remember(prev);inspect();repaint();
}
function zoomPlan(ratio,anchor){
  const c=$('drawing'),old=state.zoom;
  state.zoom=G.clamp(state.zoom*ratio,.45,5);
  const f=state.zoom/old,dx=(anchor?.[0]??c.clientWidth/2)-c.clientWidth*.5-(c.clientWidth<490?8:13);
  const dy=(anchor?.[1]??c.clientHeight/2)-c.clientHeight*.5-8;
  state.panX=dx-(dx-state.panX)*f;state.panY=dy-(dy-state.panY)*f;
  $('zoom').textContent=Math.round(state.zoom*100)+'%';repaint();
}
function download(data,extension,type) {
  const title=state.doc.key||state.doc.file.replace(/\.[^.]+$/,'');
  const a=document.createElement('a');a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));
  a.download='Roomweave-'+title.replace(/[^\w\u3400-\u9fff.-]/g,'-').slice(0,72)+extension;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
  hideMenus();
}
function saveProject(){
  download(JSON.stringify(state.doc),'.roomweave.json','application/json');
  state.saved=geometry();
}

