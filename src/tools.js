Object.assign(wordPairs,{
  tools:['Edit room layout','调整房间布局'],split:['Split','拆分'],merge:['Merge','合并'],add:['Add','新增'],remove:['Delete','删除'],
  direction:['Partition','隔墙方向'],vertical:['Vertical','竖向'],horizontal:['Horizontal','横向'],
  offset:['From left (m)','距左侧 (m)'],bottom:['From base (m)','距下侧 (m)'],partition:['Thickness (mm)','墙厚 (mm)'],
  joinWith:['Merge with','与下列房间合并'],newWidth:['Width (m)','宽度 (m)'],newHeight:['Depth (m)','进深 (m)'],
  splitHelp:['The offset is the clear distance from the left or bottom edge of the room bounds to the new partition.','距离从选中房间外接矩形的左侧或下侧起算，至新隔墙的近侧墙面。'],
  mergeHelp:['The shared partition will be removed. Choose a neighbour shown in green to join the two areas.','选中的相邻房间显示为绿色。应用后移除相邻隔墙，合成一间。'],
  addHelp:['Coordinates locate the lower left corner in the plan. The original lower left interior bounds are at (0, 0) m. Keep at least 40 mm between rooms.','坐标为房间左下角相对原始平面图室内边界左下角的位置。两间房保持至少 40 mm 间距。'],
  removeHelp:['This removes the highlighted room from the plan. Undo can restore it.','删除高亮房间，可以使用撤销恢复。'],
  cannot:['This change would leave an invalid layout. Check the gap, size and neighbouring rooms.','此操作会产生无效布局，请检查间距、尺寸或相邻房间。'],
  manual:['This face was added or extended by hand. Verify its location against the scan.','该墙面由人工新增或延长，需对照扫描确认位置。'],
  noJoin:['No directly adjacent room can be merged safely.','没有能直接合并的相邻房间。']
});
symbols.divide='M3 4h18v16H3zM12 4v16M3 13h9';
handbook.splice(3,0,['Repair a split or missing room','修正误分或遗漏','The partition button beside the room name opens layout tools. Preview a split, merge adjacent rooms, insert a rectangle or delete a room. Green marks the proposed change. Newly inferred edges need review.','房间名旁的分隔图标可打开布局工具。可预览拆分、合并相邻房间、补画矩形房间或删除房间。绿色表示预计变化，新增边线需要核实。']);
let layoutAction='split',joins=[],pendingEdit=null;
function previewLayout(){
  const action=layoutAction,source=state.doc.rooms,idx=state.room,r=source[idx];
  let rooms=null,focus=idx,highlights=[],message=T(action+'Help');
  if(action==='split'){
    const k=+$('direction').value;
    $('offsetLabel').textContent=T(k?'bottom':'offset');
    rooms=Layout.split(source,idx,k,$('offset').valueAsNumber,$('partition').valueAsNumber/1000);
    if(rooms)highlights=[idx,rooms.length-1];
  }
  if(action==='merge'){
    const choice=joins[+$('neighbor').value];
    if(choice){rooms=choice.rooms;focus=choice.focus;highlights=[focus];}
    else message=T('noJoin');
  }
  if(action==='add'){
    const [x,y,w,h]=['newX','newY','newWidth','newHeight'].map(id=>$(id).valueAsNumber);
    if([x,y,w,h].every(Number.isFinite)&&w>=.12&&h>=.12&&Math.max(w,h)<=140)
      rooms=Layout.append(source,[x,y],[x+w,y+h]);
    if(rooms){focus=rooms.length-1;highlights=[focus];}
  }
  if(action==='remove'&&source.length>1){rooms=source.filter((_,j)=>j!==idx);focus=Math.min(idx,rooms.length-1);}
  const shown=rooms&&action!=='remove'?rooms:source;
  if(!rooms||action==='remove')highlights=[idx];
  const B=G.bounds(shown.flatMap(q=>q.points)),pad=Math.max(B.w,B.h)*.05;
  const vb=[B.x-pad,-B.Y-pad,B.w+pad*2,B.h+pad*2].join(' ');
  let svg='<svg viewBox="'+vb+'" aria-hidden="true">';
  shown.forEach((q,j)=>{
    const color=highlights.includes(j)?(action==='remove'||!rooms?'#e9ae7a':'#6bc8b0'):'#dce7e4';
    svg+='<polygon fill="'+color+'" stroke="#214c4c" stroke-width="1.5" vector-effect="non-scaling-stroke" points="'+q.points.map(([x,y])=>[x,-y].join(',')).join(' ')+'"/>';
  });
  $('layoutPreview').innerHTML=svg+'</svg>';
  $('layoutInfo').textContent=(action==='add'?'':roomName(r)+'   ·   ')+source.length+' → '+(rooms?rooms.length:'—')+' '+T('rooms');
  $('layoutExplain').textContent=rooms||!joins.length&&action==='merge'?message:T('cannot');
  pendingEdit=rooms?{rooms,focus}:null;$('applyLayout').disabled=!pendingEdit;
}
function defaultOffset(){
  const b=G.bounds(state.doc.rooms[state.room].points),k=+$('direction').value;
  $('offset').value=G.round(((k?b.h:b.w)-.12)/2);
}
function showLayout(action){
  layoutAction=action;
  for(const key of ['split','merge','add','remove']){
    $(key).classList.toggle('active',key===action);$(key).setAttribute('aria-pressed',String(key===action));
  }
  $('splitOptions').hidden=action!=='split';$('joinOptions').hidden=action!=='merge';$('addOptions').hidden=action!=='add';
  previewLayout();
}
$('tools').onclick=()=>{
  const r=state.doc.rooms[state.room],B=G.bounds(r.points);
  $('direction').value=B.w>=B.h?'0':'1';$('partition').value=120;defaultOffset();
  $('newX').value=G.round(G.bounds(state.doc.rooms.flatMap(q=>q.points)).X+.15);
  $('newY').value=B.y;$('newWidth').value=2;$('newHeight').value=2.6;
  joins=Layout.joins(state.doc.rooms,state.room);
  $('neighbor').replaceChildren(...joins.map((c,i)=>new Option(roomName(state.doc.rooms[c.neighbor]),i)));
  $('remove').disabled=state.doc.rooms.length<=1;
  showLayout('split');$('toolsBox').showModal();
};
for(const id of ['split','merge','add','remove'])$(id).onclick=()=>showLayout(id);
for(const id of ['offset','partition','newX','newY','newWidth','newHeight','neighbor'])$(id).oninput=previewLayout;
$('direction').onchange=()=>{defaultOffset();previewLayout();};
$('applyLayout').onclick=()=>{
  if(!pendingEdit)return;
  const prev=snapshot();
  state.doc.rooms=copy(pendingEdit.rooms);state.room=pendingEdit.focus;
  state.face=chooseStart(state.doc.rooms[state.room]);state.hover=null;
  pendingEdit=null;G.calc(state.doc);remember(prev);fitPlan();$('toolsBox').close();showTab('plan');
};

