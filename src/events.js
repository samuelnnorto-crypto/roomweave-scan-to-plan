'use strict';
function validateProject(doc) {
  const fail=()=>{throw Error('format');};
  if(doc?.schema!=='roomweave/1'||doc.units!=='m'||!G.valid(doc.rooms))fail();
  if(doc.rooms.reduce((s,r)=>s+r.points.length,0)>1024)fail();
  if(!(doc.pose?.height_m>=1.65&&doc.pose.height_m<=8&&doc.settings?.exterior_m>=.08&&doc.settings.exterior_m<=.60))fail();
  if(!Number.isFinite(doc.pose.height_m)||!Number.isFinite(doc.settings.exterior_m)||!Number.isSafeInteger(doc.counts?.triangles))fail();
  const cloud=doc.cloud;
  if(!cloud||!Number.isInteger(cloud.count)||cloud.count<=0||cloud.count>200000||
    ![.001,.005].includes(cloud.step_m)||typeof cloud.xyz_i16le!=='string'||
    cloud.xyz_i16le.length!==8*cloud.count||!/^[0-9a-zA-Z+/]+$/.test(cloud.xyz_i16le))fail();
  for(const [i,r] of doc.rooms.entries()){
    if(typeof r.name!=='string'||r.name.length>40||!Array.isArray(r.quality)||r.quality.length!==r.points.length||
      r.quality.some(v=>!v||typeof v!=='object'||typeof v.review!=='boolean'))fail();
    if(!/^R\d{2,3}$/.test(r.id)||doc.rooms.some((other,j)=>j<i&&other.id===r.id))fail();
  }
  if(typeof doc.file!=='string')fail();
  const example=ex.find(q=>q.key===doc.key&&q.file===doc.file);
  if(example){
    for(const field of ['title','zh','source','credit','doi','reference_count'])doc[field]=example[field];
  }else{
    doc.title=doc.file.slice(0,75).replace(/\.[^.]+$/,'');doc.source='local';delete doc.zh;delete doc.key;
    delete doc.credit;delete doc.doi;
  }
  return doc;
}
function stage(key){
  if(!key){$('busy').hidden=true;$('importBody').hidden=false;$('process').disabled=!chosenFile;return;}
  $('busy').hidden=false;$('importBody').hidden=true;$('process').disabled=true;
  $('progressLabel').textContent=T(key);$('busy').querySelector('progress').value=['read','align','trace','fit'].indexOf(key)+.6;
}
function stopTask(){
  runToken++;
  if(task){task.worker.terminate();URL.revokeObjectURL(task.url);clearTimeout(task.timeout);task=null;}
  stage(null);
}
function failed(reason){
  stopTask();$('err').hidden=false;
  const known=['size','format','faces','scale','large','axes','topology','empty','timed','worker'];
  $('err').textContent=T(known.includes(reason)?reason:'format');
}
function processFile(f){
  chosenFile=f;$('err').hidden=true;$('process').disabled=!f;
  $('drop').querySelector('b').textContent=f?f.name:T('drop');
  document.querySelector('#importBody .options').hidden=Boolean(f&&/\.json$/i.test(f.name));
}

function openImport(file){
  hideMenus();stopTask();$('files').value='';processFile(file);$('importBox').showModal();
}
async function extract(){
  const f=chosenFile;if(!f)return;
  $('err').hidden=true;stage('read');
  const current=++runToken;
  const success=doc=>{
    if(current!==runToken)return;
    try{
      const project=validateProject(doc);
      stopTask();$('importBox').close();loadProject(project);toast(T('opened'));
    }catch(e){failed(e.message);}
  };
  try {
    const isProject=/\.json$/i.test(f.name);
    if(!f.size||f.size>(isProject?6:100)*1024*1024)throw Error('size');
    if(isProject){const json=await f.text();success(JSON.parse(json));return;}
    const raw=await f.arrayBuffer();
    if(current!==runToken)return;
    const source=[createGeometry,readMesh,sampleMesh,segmentCloud,fitRooms,startWorker].map(fn=>fn.toString()).join('\n')+'\nconst G=createGeometry();startWorker();';
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    let worker;
    try{worker=new Worker(url);}catch(e){URL.revokeObjectURL(url);throw Error('worker');}
    task={worker,url,timeout:setTimeout(()=>failed('timed'),110000)};
    worker.onmessage=e=>{
      if(current!==runToken)return;
      if(e.data.stage)stage(e.data.stage);
      else if(e.data.failure)failed(e.data.failure);
      else success(e.data.result);
    };
    worker.onerror=()=>failed('worker');
    const options={scale:+$('units').value,up:$('up').value,gap:+$('gap').value};
    worker.postMessage({file:f.name,options,raw},[raw]);
  } catch(e){if(current===runToken)failed(e.message);}
}
function localPoint(e){const r=e.currentTarget.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];}
function nearest(u,v,threshold=10){
  const view=state.view;if(!view)return null;
  const [x,y]=view.R(u,v);let best=null,d=threshold;
  for(const [i,room] of state.doc.rooms.entries())for(const e of G.edges(room.points)){
    const distance=G.distance(e,x,y)*view.k;
    if(distance<d){d=distance;best={room:i,face:e.i,axis:e.axis};}
  }
  return best;
}
let stroke=null,orbitDrag=null;
const drawing=$('drawing'),source=$('source');
drawing.addEventListener('pointerdown',e=>{
  if(stroke||e.button!==0)return;
  const [x,y]=localPoint(e),hit=nearest(x,y,e.pointerType==='touch'?15:10);
  drawing.setPointerCapture(e.pointerId);
  state.hover=null;
  if(hit){
    selectEdge(hit.room,hit.face);
    const a=G.edge(state.doc.rooms[hit.room].points,hit.face);
    stroke={id:e.pointerId,x,y,hit,a,k:state.view.k,previous:snapshot(),moved:false};
    drawing.style.cursor=a.axis?'ns-resize':'ew-resize';
  }else{
    const point=state.view.R(x,y);
    const room=state.doc.rooms.findIndex(r=>G.inside(r.points,...point));
    stroke={id:e.pointerId,x,y,room,panX:state.panX,panY:state.panY,moved:false};
    drawing.style.cursor='grabbing';
  }
});
drawing.addEventListener('pointermove',e=>{
  const [x,y]=localPoint(e);
  if(!stroke){
    const hit=nearest(x,y);
    drawing.style.cursor=hit?(hit.axis?'ns-resize':'ew-resize'):'grab';
    if(state.hover?.room!==hit?.room||state.hover?.face!==hit?.face){
      state.hover=hit;Painter.plan(drawing,state);
    }
    return;
  }
  if(e.pointerId!==stroke.id)return;
  const dx=x-stroke.x,dy=y-stroke.y;
  if(Math.hypot(dx,dy)<3&&!stroke.moved)return;
  stroke.moved=true;
  if(stroke.hit){
    const a=stroke.a,offset=(a.axis===0?dx:-dy)/stroke.k;
    const valid=changeFace(a.v+Math.round(offset*100)/100);
    const span=G.across(state.doc.rooms[state.room].points,state.face);
    $('tip').hidden=false;$('tip').textContent=valid?span.toFixed(3)+' m':T('bad');
    $('tip').style.left=G.clamp(x+10,5,Math.max(5,drawing.clientWidth-$('tip').offsetWidth-8))+'px';
    $('tip').style.top=G.clamp(y-43,2,drawing.clientHeight-44)+'px';
    $('dimension').value=span.toFixed(3);
    $('area').firstChild.textContent=state.doc.area_m2.toFixed(2)+' ';
    Painter.plan(drawing,state);
  }else{
    state.panX=stroke.panX+dx;state.panY=stroke.panY+dy;Painter.plan(drawing,state);
  }
});
function endStroke(e,cancelled=false){
  if(!stroke||stroke.id!==e.pointerId)return;
  const s=stroke;stroke=null;$('tip').hidden=true;
  if(drawing.hasPointerCapture(e.pointerId))drawing.releasePointerCapture(e.pointerId);
  drawing.style.cursor='grab';
  if(cancelled&&s.previous)restore(s.previous);
  else if(s.hit){remember(s.previous);refresh();}
  else if(!s.moved&&s.room>=0)selectEdge(s.room,chooseStart(state.doc.rooms[s.room]));
}
drawing.addEventListener('pointerup',e=>endStroke(e));
drawing.addEventListener('pointercancel',e=>endStroke(e,true));
drawing.addEventListener('pointerleave',()=>{if(!stroke){state.hover=null;Painter.plan(drawing,state);}});
drawing.addEventListener('wheel',e=>{e.preventDefault();zoomPlan(Math.exp(-G.clamp(e.deltaY,-200,200)*.0018),localPoint(e));},{passive:false});
drawing.onkeydown=e=>{
  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();
  const edge=G.edge(state.doc.rooms[state.room].points,state.face);
  const dir=['ArrowUp','ArrowRight'].includes(e.key)?1:-1;
  nudge(dir*edge.dir*(e.shiftKey?.10:.01));
};
source.onpointerdown=e=>{
  if(e.button!==0||orbitDrag)return;
  source.setPointerCapture(e.pointerId);
  orbitDrag={id:e.pointerId,x:e.clientX,y:e.clientY,a:state.rot,b:state.tilt};
};
source.onpointermove=e=>{
  if(!orbitDrag||e.pointerId!==orbitDrag.id)return;
  state.rot=orbitDrag.a+(e.clientX-orbitDrag.x)*.007;
  state.tilt=G.clamp(orbitDrag.b+(e.clientY-orbitDrag.y)*.006,.08,Math.PI/2);viewStatus();repaint();
};
source.onpointercancel=source.onpointerup=e=>{if(orbitDrag?.id===e.pointerId)orbitDrag=null;};
source.onwheel=e=>{e.preventDefault();state.sourceZoom=G.clamp(state.sourceZoom*Math.exp(-e.deltaY*.0014),.45,3);repaint();};
source.onkeydown=e=>{
  const step={ArrowRight:[.10,0],ArrowLeft:[-.10,0],ArrowUp:[0,.10],ArrowDown:[0,-.10]}[e.key];if(!step)return;
  e.preventDefault();state.rot+=step[0];state.tilt=G.clamp(state.tilt+step[1],.08,Math.PI/2);viewStatus();repaint();
};

$('example').onclick=()=>popMenu('examples','example');
$('more').onclick=()=>popMenu('saveOptions','more');
document.addEventListener('click',e=>{if(!e.target.closest('.pop'))hideMenus();});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')hideMenus();
  if(document.querySelector('dialog[open]')||e.target.matches('input,select,textarea')||stroke)return;
  if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){
    e.preventDefault();undo(e.key.toLowerCase()==='z'&&!e.shiftKey);
  }
});
$('lang').onclick=()=>{lang=1-lang;localize();};
$('guide').onclick=()=>$('guideBox').showModal();
all('[data-close]').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close());
$('tabscan').onclick=()=>showTab('scan');$('tabplan').onclick=()=>showTab('plan');
$('open').onclick=()=>maybeChange(()=>openImport(null));
$('files').onchange=e=>processFile(e.target.files[0]);
$('drop').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();$('files').click();}};
$('process').onclick=extract;
$('importBox').addEventListener('close',stopTask);
window.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files')){e.preventDefault();$('drop').classList.add('over');}});
window.addEventListener('dragleave',()=>$('drop').classList.remove('over'));
window.addEventListener('drop',e=>{
  e.preventDefault();$('drop').classList.remove('over');
  const file=e.dataTransfer?.files[0];if(!file||task)return;
  if($('importBox').open)processFile(file);
  else if(!document.querySelector('dialog[open]'))maybeChange(()=>openImport(file));
});
$('orbit').onclick=() =>sourceHome(false);$('home').onclick=()=>sourceHome(false);$('topView').onclick=()=>sourceHome(true);
$('overlay').onchange=e=>{state.overlay=e.target.checked;repaint();};
$('clip').oninput=e=>setCut(+e.target.value);
$('fit').onclick=$('zoom').onclick=fitPlan;
$('in').onclick=()=>zoomPlan(1.23);$('out').onclick=()=>zoomPlan(1/1.23);
$('undo').onclick=()=>undo(true);$('redo').onclick=()=>undo(false);
$('checks').onclick=()=>{
  const w=warnings();if(!w.length)return;
  const i=w.findIndex(x=>x.room===state.room&&x.face===state.face),v=w[(i+1)%w.length];
  selectEdge(v.room,v.face,true);
};
$('room').onchange=e=>{const i=+e.target.value;selectEdge(i,chooseStart(state.doc.rooms[i]),true);};
$('face').onchange=e=>selectEdge(state.room,+e.target.value,true);
$('smaller').onclick=()=>nudge(-.01);$('larger').onclick=()=>nudge(.01);
$('dimension').onchange=e=>{
  const v=e.target.valueAsNumber;
  if(!Number.isFinite(v)||v<.12||v>140){toast(T('invalid'));inspect();return;}
  nudge(v-G.across(state.doc.rooms[state.room].points,state.face));
};
$('thickness').onchange=e=>{
  const value=Math.round(e.target.valueAsNumber);
  if(!Number.isFinite(value)||value<80||value>600){toast(T('badThickness'));inspect();return;}
  const prev=snapshot();state.doc.settings.exterior_m=value/1000;G.calc(state.doc);remember(prev);inspect();
};
for(const ele of [$('dimension'),$('thickness')])ele.onkeydown=e=>{if(e.key==='Enter')ele.blur();};
$('rename').onclick=()=>{
  $('newName').value=roomName(state.doc.rooms[state.room]);$('renameBox').showModal();$('newName').select();
};
$('applyName').onclick=()=>{
  const v=$('newName').value.trim().replace(/[\x00-\x1f]/g,' ');
  if(!v){$('newName').focus();return;}
  const previous=snapshot(),r=state.doc.rooms[state.room];
  if(v!==roomName(r))r.name=v;
  $('renameBox').close();remember(previous);repaint();
};
$('newName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('applyName').click();};
$('reset').onclick=()=>{const prev=snapshot();restore(state.origin);remember(prev);fitPlan();toast(T('resetDone'));};
$('dxf').onclick=()=>download(G.cad(state.doc),'.dxf','application/dxf');
$('png').onclick=()=>{hideMenus();Painter.renderDownload(state).toBlob(blob=>{if(blob)download(blob,'.png','image/png');},'image/png');};
$('json').onclick=saveProject;
$('saveFirst').onclick=()=>{saveProject();$('changeBox').close();if(changing)changing();changing=null;};
$('leave').onclick=()=>{$('changeBox').close();if(changing)changing();changing=null;};
localize();loadProject(ex[0]);
new ResizeObserver(()=>repaint()).observe($('workspace'));
new ResizeObserver(()=>repaint()).observe($('stage'));
document.fonts.ready.then(repaint);

