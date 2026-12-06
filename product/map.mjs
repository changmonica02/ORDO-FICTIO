import {KOPPEN_COLORS,TEMPERATURE_COLORS,RAIN_COLORS,RAIN_LEVELS,TEMPERATURE_LEVELS,koppenName} from '../experiments/spherical-grid/climate-display.mjs';

let sequence=0;
let worker;
const pending=new Map();

export function normalizeMapView(view={},width=960,height=480){
  const zoom=Number.isFinite(view.zoom)?Math.max(1,Math.min(8,view.zoom)):1;
  const maxX=width*(zoom-1)/2,maxY=height*(zoom-1)/2;
  return {zoom,x:Number.isFinite(view.x)?Math.max(-maxX,Math.min(maxX,view.x)):0,
    y:Number.isFinite(view.y)?Math.max(-maxY,Math.min(maxY,view.y)):0};
}

export function panMapView(view,dx,dy,width=960,height=480){
  const current=normalizeMapView(view,width,height);
  return normalizeMapView({...current,x:current.x+dx,y:current.y+dy},width,height);
}

export function zoomMapView(view,zoom,x=480,y=240,width=960,height=480){
  const current=normalizeMapView(view,width,height);
  const nextZoom=Math.max(1,Math.min(8,Number.isFinite(zoom)?zoom:current.zoom));
  const ratio=nextZoom/current.zoom;
  return normalizeMapView({zoom:nextZoom,x:x-(x-current.x-width/2)*ratio-width/2,
    y:y-(y-current.y-height/2)*ratio-height/2},width,height);
}

export function mapLegendItems(mode,codes=[]){
  if(mode==='temperature')return TEMPERATURE_COLORS.map((color,index)=>({color,label:index===0?`＜${TEMPERATURE_LEVELS[0]} °C`:
    index===TEMPERATURE_LEVELS.length?`≥${TEMPERATURE_LEVELS.at(-1)} °C`:`${TEMPERATURE_LEVELS[index-1]}～＜${TEMPERATURE_LEVELS[index]} °C`}));
  if(mode==='precipitation')return RAIN_COLORS.map((color,index)=>({color,label:index===0?`＜${RAIN_LEVELS[0]} mm/月`:
    index===RAIN_LEVELS.length?`≥${RAIN_LEVELS.at(-1)} mm/月`:`${RAIN_LEVELS[index-1]}～＜${RAIN_LEVELS[index]} mm/月`}));
  if(mode==='koppen')return codes.map((code,index)=>({color:KOPPEN_COLORS[index]??'#777',label:`${code}｜${koppenName(code,true)} / ${koppenName(code,false)}`}));
  return [];
}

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

export function drawMap(canvas,drawing,{style='terrain',mode='terrain',month=0,relief=true,rivers=true,lakes=true,contours=false,plates=false,boundaries=false,view}={}) {
  const context=canvas.getContext('2d');
  const width=canvas.width,height=canvas.height;
  const viewport=normalizeMapView(view,width,height);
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
  const point=([longitude,latitude])=>{
    const x=(longitude+180)/360*width,y=(90-latitude)/180*height;
    return [(x-width/2)*viewport.zoom+width/2+viewport.x,(y-height/2)*viewport.zoom+height/2+viewport.y];
  };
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
  const climate=drawing.climate,monthData=climate?.months?.[Math.max(0,Math.min(11,month))];
  if(['temperature','precipitation','koppen'].includes(mode)&&climate?.rings&&monthData){
    const groups=new Map();
    for(let i=0;i<climate.rings.length;i++){
      let color;
      if(mode==='temperature')color=TEMPERATURE_COLORS[TEMPERATURE_LEVELS.filter(level=>monthData.temperature[i]/10>=level).length];
      else if(mode==='precipitation')color=RAIN_COLORS[RAIN_LEVELS.filter(level=>monthData.precipitation[i]>=level).length];
      else{
        const value=climate.koppen[i],index=typeof value==='number'?value:climate.codes?.indexOf(value);
        color=KOPPEN_COLORS[index]??'#777';
      }
      const ring=climate.rings[i];if(!ring?.length)continue;
      if(!groups.has(color))groups.set(color,[]);groups.get(color).push(ring);
    }
    for(const [color,rings] of groups)regions(rings,color);
  }else{
    regions(drawing.land,colors.land);
    if(relief)for(const layer of drawing.relief??[]) regions(layer.rings,layer.color);
  }
  if(plates)for(const plate of drawing.plates??[])regions(plate.rings,plate.color);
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
  if(contours||mode==='contours'){
    context.beginPath();
    for(const contour of drawing.contours??[])for(const line of contour.lines??[])
      line.forEach((position,index)=>{const [x,y]=point(position);if(index===0)context.moveTo(x,y);else context.lineTo(x,y);});
    context.strokeStyle=style==='blueprint'?'#8bd4e8':'#665e4f';context.lineWidth=.6;context.stroke();
  }
  if(boundaries){
    context.beginPath();
    for(const line of drawing.plateBoundaries??[])
      line.forEach((pointValue,index)=>{const [x,y]=point(pointValue);if(index===0)context.moveTo(x,y);else context.lineTo(x,y);});
    context.strokeStyle=style==='blueprint'?'#e99c7b':'#9d5949';context.lineWidth=1;context.stroke();
  }
  if(drawing.coast?.coast?.length){
    context.beginPath();
    for(const line of drawing.coast.coast)line.forEach((position,index)=>{const [x,y]=point(position);if(index===0)context.moveTo(x,y);else context.lineTo(x,y);});
    context.strokeStyle=colors.coast;
    context.lineWidth=0.8;
    context.stroke();
  }
}

