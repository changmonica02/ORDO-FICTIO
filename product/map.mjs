let sequence=0;

export function requestMap(action,value,onProgress=()=>{}) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker('/global-map-worker.js');
    const id=++sequence;
    const stop=()=>{
      clearTimeout(timer);
      worker.terminate();
    };
    const timer=setTimeout(()=>{stop();reject(new Error('地圖作業逾時'));},120000);
    worker.onmessage=({data})=>{
      if(data.id!==id) return;
      if(data.progress){onProgress(data.progress);return;}
      stop();
      if(data.error) reject(new Error(data.error)); else resolve(data);
    };
    worker.onerror=()=>{stop();reject(new Error('地圖引擎啟動失敗'));};
    worker.postMessage({id,action,language:'zh-TW',[action==='generate'?'settings':'project']:value});
  });
}

export function drawMap(canvas,drawing) {
  const context=canvas.getContext('2d');
  const width=canvas.width,height=canvas.height;
  context.fillStyle='#b8d3d1';
  context.fillRect(0,0,width,height);
  function regions(paths,color) {
    context.beginPath();
    for (const ring of paths) {
      ring.forEach(([longitude,latitude],index)=>{
        const x=(longitude+180)/360*width,y=(90-latitude)/180*height;
        if(index===0) context.moveTo(x,y); else context.lineTo(x,y);
      });
      context.closePath();
    }
    context.fillStyle=color;
    context.fill('evenodd');
  }
  regions(drawing.land,'#d8c490');
  for(const layer of drawing.relief??[]) regions(layer.rings,layer.color);
}
