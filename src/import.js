// A browser worker parses geometry only. Materials and external references are ignored.
function readMesh(input,filename,unit) {
  const raw=new Uint8Array(input),decode=new TextDecoder('utf-8');
  if(!input.byteLength||input.byteLength>100*1024*1024)throw Error('size');
  const maxV=2300000,maxF=3500000;
  let vertices=new Float64Array(3*65536),indices=new Int32Array(3*65536),nv=0,nf=0;
  function vertex(x,y,z){
    if(nv>=maxV||![x,y,z].every(t=>Number.isFinite(t)&&Math.abs(t)<1e8))throw Error('format');
    if(nv*3===vertices.length){const a=new Float64Array(vertices.length*2);a.set(vertices);vertices=a;}
    vertices[nv*3]=x*unit;vertices[nv*3+1]=y*unit;vertices[nv*3+2]=z*unit;nv++;
  }
  function tri(a,b,c){
    if(nf>=maxF||!Number.isInteger(a)||!Number.isInteger(b)||!Number.isInteger(c))throw Error('format');
    if(nf*3===indices.length){const f=new Int32Array(indices.length*2);f.set(indices);indices=f;}
    indices[3*nf]=a;indices[3*nf+1]=b;indices[3*nf+2]=c;nf++;
  }
  if(filename.toLowerCase().endsWith('.obj')){
    const text=decode.decode(raw);
    for(let i=0;i<text.length;){
      let j=text.indexOf('\n',i);if(j<0)j=text.length;
      const row=text.slice(i,j).trimStart();i=j+1;
      if(!/^[vf]\s/.test(row))continue;
      const s=row.split('#',1)[0].trim().split(/\s+/);
      if(s[0]==='v')vertex(+s[1],+s[2],+s[3]);
      if(s[0]==='f'){
        if(s.length<4||s.length>2049)throw Error('format');
        const idx=x=>{const k=Number(x.split('/',1)[0]);return k<0?nv+k:k-1;};
        const a=idx(s[1]);let b=idx(s[2]);
        for(let k=3;k<s.length;k++){const c=idx(s[k]);tri(a,b,c);b=c;}
      }
    }
  }else if(filename.toLowerCase().endsWith('.ply')){
    const head=decode.decode(raw.subarray(0,65536)).match(/^ply\r?\n[\s\S]*?end_header\r?\n/);
    if(!head)throw Error('format');
    let pos=new TextEncoder().encode(head[0]).length;
    const fmt=head[0].match(/format (\S+)/)?.[1],layout=[];
    if(!['ascii','binary_little_endian','binary_big_endian'].includes(fmt))throw Error('format');
    const little=fmt==='binary_little_endian';
    for(const row of head[0].trim().split(/\r?\n/)){
      const w=row.trim().split(/\s+/);
      if(w[0]==='element'){
        const count=Number(w[2]);
        if(!Number.isInteger(count)||count<0||count>maxF)throw Error('format');
        layout.push({key:w[1],count,props:[]});
      }
      if(w[0]==='property'){
        if(!layout.length||w.length<3)throw Error('format');
        layout[layout.length-1].props.push({name:w[w.length-1],len:w[1]==='list'?w[2]:null,type:w[w.length-2]});
      }
    }
    if(!layout.some(e=>e.key==='face'&&e.count>0))throw Error('faces');
    const view=new DataView(input),text=fmt==='ascii'?decode.decode(raw.subarray(pos)):'';
    let from=0,tok=[],at=0;
    function read(type){
      if(fmt==='ascii'){
        if(at>=tok.length){
          if(from>=text.length)throw Error('format');
          let end=text.indexOf('\n',from);if(end<0)end=text.length;
          tok=text.slice(from,end).trim().split(/\s+/);from=end+1;at=0;
        }
        return +tok[at++];
      }
      let z;
      switch(type){
        case 'float':case 'float32':z=view.getFloat32(pos,little);pos+=4;return z;
        case 'double':case 'float64':z=view.getFloat64(pos,little);pos+=8;return z;
        case 'int':case 'int32':z=view.getInt32(pos,little);pos+=4;return z;
        case 'uint':case 'uint32':z=view.getUint32(pos,little);pos+=4;return z;
        case 'uchar':case 'uint8':return view.getUint8(pos++);
        case 'char':case 'int8':return view.getInt8(pos++);
        case 'short':case 'int16':z=view.getInt16(pos,little);pos+=2;return z;
        case 'ushort':case 'uint16':z=view.getUint16(pos,little);pos+=2;return z;
        default:throw Error('format');
      }
    }
    for(const el of layout){
      for(let i=0;i<el.count;i++){
        let x,y,z;
        for(const prop of el.props){
          if(prop.len){
            const cnt=read(prop.len);
            if(!Number.isInteger(cnt)||cnt<0||cnt>2048)throw Error('format');
            const face=el.key==='face'&&['vertex_indices','vertex_index'].includes(prop.name);
            let a,b;
            for(let j=0;j<cnt;j++){
              const v=read(prop.type);
              if(!j)a=v;else if(j>=2&&face)tri(a,b,v);b=v;
            }
          }else{
            const u=read(prop.type);
            if(prop.name==='x')x=u;else if(prop.name==='y')y=u;else if(prop.name==='z')z=u;
          }
        }
        if(el.key==='vertex')vertex(x,y,z);
      }
    }
  }else throw Error('format');
  if(nv<8||nf<8)throw Error('faces');
  const f=indices.subarray(0,3*nf),v=vertices.subarray(0,3*nv);
  for(let i=0;i<f.length;i++)if(f[i]<0||f[i]>=nv)throw Error('format');
  return {v,f,nv,nf};
}

