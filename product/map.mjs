let sequence=0;
let worker;
const pending=new Map();

function mapWorker() {
  if(worker) return worker;
  worker=new Worker('/global-map-worker.js');
  worker.onmessage=({data})=>{
    const request=pending.get(data.id);
    if(!request) return;
    if(data.progress){request.onProgress(data.progress);return;}
    if(request.action==='preview'){
      clearTimeout(request.timer);
      pending.delete(data.id);
      if(data.error)request.reject(new Error(data.error));else request.resolve({project:null,drawing:data.drawing});
      return;
    }
    clearTimeout(request.timer);
    pending.delete(data.id);
    if(data.error) request.reject(new Error(data.error)); else request.resolve(data);
  };
  worker.onerror=()=>{
    for(const request of pending.values()){
      clearTimeout(request.timer);
      request.reject(new Error('地圖引擎啟動失敗'));
    }
    pending.clear();
    worker?.terminate();
    worker=undefined;
  };
  return worker;
}

export function requestMap(action,value,onProgress=()=>{},options={}) {
  return new Promise((resolve,reject)=>{
    const id=++sequence;
    const timer=setTimeout(()=>{
      pending.delete(id);
      reject(new Error('地圖作業逾時'));
    },120000);
    pending.set(id,{action,resolve:value=>{clearTimeout(timer);pending.delete(id);resolve(value);},reject,onProgress,timer});
    try{mapWorker().postMessage({id,action,language:'zh-TW',...(['generate','preview'].includes(action)?{settings:value}:{project:value}),...options});}
    catch(error){clearTimeout(timer);pending.delete(id);reject(error instanceof Error?error:new Error(String(error)));}
  });
}

export function drawMap(canvas,drawing,{style='terrain',relief=true,rivers=true,lakes=true}={}) {
  const context=canvas.getContext('2d');
  const width=canvas.width,height=canvas.height;
  const palettes={
    terrain:{sea:'#b8d3d1',land:'#d8c490',coast:'#766248',river:'#397ca5',lake:'#78afc1'},
    antique:{sea:'#d6c9a4',land:'#e7d9b0',coast:'#796b4d',river:'#587f82',lake:'#7c9d9d'},
    modern:{sea:'#b7d7e3',land:'#a8c99a',coast:'#526a53',river:'#3182bd',lake:'#5aa6c5'},
    nautical:{sea:'#164b68',land:'#d2c08e',coast:'#f1e7c8',river:'#70c4dc',lake:'#51a8c9'},
    blueprint:{sea:'#102e48',land:'#173f5f',coast:'#8bd4e8',river:'#60cae5',lake:'#3689a8'},
    night:{sea:'#101b2b',land:'#3c4653',coast:'#8d9aa8',river:'#4e8ea8',lake:'#3a7794'},
  };
  const colors=palettes[style]??palettes.terrain;
  context.fillStyle=colors.sea;
  context.fillRect(0,0,width,height);
  const point=([longitude,latitude])=>[(longitude+180)/360*width,(90-latitude)/180*height];
  function regions(paths,color) {
    if(!paths?.length)return;
    context.beginPath();
    for (const ring of paths) {
      ring.forEach((position,index)=>{
        const [x,y]=point(position);
        if(index===0) context.moveTo(x,y); else context.lineTo(x,y);
      });
      context.closePath();
    }
    context.fillStyle=color;
    context.fill('evenodd');
  }
  regions(drawing.land,colors.land);
  if(relief)for(const layer of drawing.relief??[]) regions(layer.rings,layer.color);
  if(lakes)for(const lake of drawing.natural?.lakes??[]) regions(lake.rings,colors.lake);
  if(rivers){
    context.beginPath();
    for(const river of drawing.natural?.rivers??[]) for(const line of river.lines??[]){
      line.forEach((position,index)=>{const [x,y]=point(position);if(index===0)context.moveTo(x,y);else context.lineTo(x,y);});
    }
    context.strokeStyle=colors.river;
    context.lineWidth=1.15;
    context.lineCap='round';
    context.lineJoin='round';
    context.stroke();
  }
  if(drawing.coast?.coast?.length){
    context.beginPath();
    for(const line of drawing.coast.coast)line.forEach((position,index)=>{const [x,y]=point(position);if(index===0)context.moveTo(x,y);else context.lineTo(x,y);});
    context.strokeStyle=colors.coast;
    context.lineWidth=0.8;
    context.stroke();
  }
}

