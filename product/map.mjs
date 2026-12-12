import {assignment} from '../src/features/worldMap/humanGeography.ts';
import {unwrapRing} from '../src/features/worldMap/globalMapGeometry.ts';
import {KOPPEN_COLORS,TEMPERATURE_COLORS,RAIN_COLORS,RAIN_LEVELS,TEMPERATURE_LEVELS,koppenName} from '../experiments/spherical-grid/climate-display.mjs';

import {ecosystemDrawBands} from '../src/features/worldMap/ecosystemDrawing.ts';
import {displayModes,modeAvailable,elevationLevels,elevationColors,depthLevels,depthColors} from '../src/features/worldMap/globalMapDisplay.ts';

export function availableMapModes(drawing){
  const supported=['terrain','heightmap','contours','temperature','precipitation','ecosystems','koppen','political','culture'];
  return displayModes.filter(([mode])=>supported.includes(mode)&&modeAvailable(mode,drawing));
}

let sequence=0;
let worker;
const pending=new Map();

export function normalizeMapView(view={},width=960,height=480){
  const zoom=Number.isFinite(view.zoom)?Math.max(1,Math.min(8,view.zoom)):1;
  const maxX=width*(zoom-1)/2,maxY=height*(zoom-1)/2;
  return {zoom,x:Number.isFinite(view.x)?Math.max(-maxX,Math.min(maxX,view.x)):0,
    y:Number.isFinite(view.y)?Math.max(-maxY,Math.min(maxY,view.y)):0};
}

export function centerMapView([longitude,latitude],zoom,width=960,height=480){
  return normalizeMapView({zoom,x:-longitude*width*zoom/360,y:latitude*height*zoom/180},width,height);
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

export function mapLegendItems(mode,codes=[],ecosystems){
  if(mode==='temperature')return TEMPERATURE_COLORS.map((color,index)=>({color,label:index===0?`＜${TEMPERATURE_LEVELS[0]} °C`:
    index===TEMPERATURE_LEVELS.length?`≥${TEMPERATURE_LEVELS.at(-1)} °C`:`${TEMPERATURE_LEVELS[index-1]}～＜${TEMPERATURE_LEVELS[index]} °C`}));
  if(mode==='precipitation')return RAIN_COLORS.map((color,index)=>({color,label:index===0?`＜${RAIN_LEVELS[0]} mm/月`:
    index===RAIN_LEVELS.length?`≥${RAIN_LEVELS.at(-1)} mm/月`:`${RAIN_LEVELS[index-1]}～＜${RAIN_LEVELS[index]} mm/月`}));
  if(mode==='koppen')return codes.map((code,index)=>({color:KOPPEN_COLORS[index]??'#777',label:`${code}｜${koppenName(code,true)} / ${koppenName(code,false)}`}));
  if(mode==='ecosystems'&&ecosystems){
    const catalog=ecosystems.habitatCatalog??ecosystems.catalog;
    return catalog.map(([,english,chinese,color])=>({color,label:chinese+' / '+english}));
  }
  return [];
}

function mapWorker() {
  if(worker) return worker;
  worker=new Worker('/global-map-worker.js');
  worker.onmessage=({data})=>{
    const request=pending.get(data.id);
    if(!request) return;
    if(data.previewDrawing){request.onPreview?.(data.previewDrawing);return;}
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
    const {onPreview,...payload}=options;
    pending.set(id,{action,onPreview,resolve:value=>{clearTimeout(timer);pending.delete(id);resolve(value);},reject,onProgress,timer});
    try{mapWorker().postMessage({id,action,language:'zh-TW',...(['generate','preview'].includes(action)?{settings:value}:{project:value}),...payload,...(onPreview?{previewFirst:true}:{})});}
    catch(error){clearTimeout(timer);pending.delete(id);reject(error instanceof Error?error:new Error(String(error)));}
  });
}

export function drawMap(canvas,drawing,{style='terrain',mode='terrain',month=0,relief=true,rivers=true,lakes=true,contours=false,plates=false,boundaries=false,currents=false,view,heightDraft,riverDraft,human,humanLayer,borders=false,names=false,geology=false}={}) {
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
  const point=([longitude,latitude],shift=0)=>{
    const x=(longitude+shift+180)/360*width,y=(90-latitude)/180*height;
    return [(x-width/2)*viewport.zoom+width/2+viewport.x,(y-height/2)*viewport.zoom+height/2+viewport.y];
  };
  function trace(path,closed=false) {
    if(!path.length)return;
    const shifts=[0];
    if(path.some(([longitude])=>longitude < -180))shifts.push(360);
    if(path.some(([longitude])=>longitude > 180))shifts.push(-360);
    for(const shift of shifts){
      path.forEach((position,index)=>{
        const [x,y]=point(position,shift);
        if(index===0)context.moveTo(x,y);
        else context.lineTo(x,y);
      });
      if(closed)context.closePath();
    }
  }
  function areaPath(paths,inverse=false) {
    context.beginPath();
    if(inverse)context.rect(0,0,width,height);
    for(const ring of paths)trace(ring,true);
  }
  function regions(paths,color,inverse=false) {
    if(!paths?.length&&!inverse)return;
    areaPath(paths??[],inverse);
    context.fillStyle=color;
    context.fill('evenodd');
  }
  const surface=drawing.surface;
  const coastline=surface?.coast??(Array.isArray(drawing.coast)?drawing.coast:[]);
  const land=surface?.land??drawing.land;
  const landInverse=surface?.inverse??false;
  const climate=drawing.climate;
  const monthIndex=Number.isInteger(month)?Math.max(0,Math.min(11,month)):0;
  const monthData=climate?.months?.[monthIndex];
  if(mode==='heightmap'&&drawing.scalarMesh?.cellRings){
    const {cellRings,heights,tintHeights,oceanMask}=drawing.scalarMesh;
    const groups=new Map();
    cellRings.forEach((ring,index)=>{
      if(!ring?.length)return;
      const ocean=Boolean(oceanMask?.[index]);
      const levels=ocean?depthLevels:elevationLevels,palette=ocean?depthColors:elevationColors;
      const height=tintHeights?.[index]??heights[index];
      const color=palette[levels.filter(level=>height>=level).length];
      if(!groups.has(color))groups.set(color,[]);
      groups.get(color).push(ring);
    });
    for(const [color,rings] of groups)regions(rings,color);
  }else if(['temperature','precipitation','koppen'].includes(mode)&&climate?.rings&&monthData){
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
  }else if(mode==='ecosystems'&&drawing.natural?.ecosystems){
    const bands=ecosystemDrawBands(drawing.natural);
    for(const realm of ['land','sea']){
      context.save();
      areaPath(land,realm==='land'?landInverse:!landInverse);
      context.clip('evenodd');
      for(const band of bands.filter(value=>value.clip===realm))regions(band.rings,band.color,band.inverse);
      context.restore();
    }
  }else{
    if(relief)for(const layer of (drawing.relief??[]).slice(0,6))regions(layer.rings,layer.color);
    regions(land,colors.land,landInverse);
    if(relief&&drawing.relief?.length>6){
      context.save();
      areaPath(land,landInverse);
      context.clip('evenodd');
      for(const layer of drawing.relief.slice(6))regions(layer.rings,layer.color);
      context.restore();
    }
  }
  if(currents&&climate?.arrows?.length&&surface){
    context.save();
    areaPath(land,!landInverse);
    context.clip('evenodd');
    context.strokeStyle=style==='night'||style==='blueprint'?'#d1eef8':'#164b68';
    context.lineWidth=1;
    context.beginPath();
    for(const {line} of climate.arrows){
      for(const shift of [-360,0,360]){
        const [x,y]=point(line[0],shift),[endX,endY]=point(line[1],shift);
        if(Math.max(x,endX)<0||Math.min(x,endX)>width||Math.max(y,endY)<0||Math.min(y,endY)>height)continue;
        const angle=Math.atan2(endY-y,endX-x),length=Math.min(3,Math.hypot(endX-x,endY-y)*.45);
        context.moveTo(x,y);
        context.lineTo(endX,endY);
        context.lineTo(endX-length*Math.cos(angle-.55),endY-length*Math.sin(angle-.55));
        context.moveTo(endX,endY);
        context.lineTo(endX-length*Math.cos(angle+.55),endY-length*Math.sin(angle+.55));
      }
    }
    context.stroke();
    context.restore();
  }
  if(plates)for(const plate of drawing.plates??[])regions(plate.rings,plate.color);
  if(lakes)for(const lake of drawing.natural?.lakes??[]) regions(lake.rings,colors.lake);
  if(rivers){
    const segments=new Map();
    for(const river of drawing.natural?.rivers??[]){
      river.lines?.forEach((line,index)=>{
        const flow=river.segmentFlows?.[monthIndex]?.[index]??river.monthly?.[monthIndex];
        const width=Number.isFinite(flow)?Math.min(4,Math.max(.6,Math.round(Math.log10(1+Math.max(0,flow))*2)*.5)) : 1.15;
        if(!segments.has(width))segments.set(width,[]);
        segments.get(width).push(line);
      });
    }
    context.strokeStyle=colors.river;
    context.lineCap='round';
    context.lineJoin='round';
    for(const [width,lines] of segments){
      context.beginPath();
      for(const line of lines)trace(line);
      context.lineWidth=width;
      context.stroke();
    }
  }
  if(contours||mode==='contours'){
    context.beginPath();
    for(const contour of drawing.contours??[])for(const line of contour.lines??[])trace(line);
    context.strokeStyle=style==='blueprint'?'#8bd4e8':'#665e4f';context.lineWidth=.6;context.stroke();
  }
  if(boundaries){
    context.beginPath();
    for(const line of drawing.plateBoundaries??[])trace(line);
    context.strokeStyle=style==='blueprint'?'#e99c7b':'#9d5949';context.lineWidth=1;context.stroke();
  }
  if(coastline.length){
    context.beginPath();
    for(const line of coastline)trace(line);
    context.strokeStyle=colors.coast;
    context.lineWidth=.8;
    context.stroke();
  }
  if(geology&&drawing.geology){
    for(const segment of drawing.geology.segments){
      context.beginPath();
      for(const line of segment.lines)trace(line);
      context.strokeStyle=segment.mode==='subduction'?'#172b57':'#16b7c8';
      context.lineWidth=1.5+segment.activity;
      context.stroke();
    }
    context.beginPath();
    for(const line of drawing.geology.islandChains)trace(line);
    context.strokeStyle='#a746bc';context.lineWidth=2;context.setLineDash([4,3]);
    context.stroke();context.setLineDash([]);
    context.fillStyle='#ed7c2b';
    for(const position of drawing.geology.volcanoes){
      context.beginPath();context.arc(...point(position),2.5,0,Math.PI*2);context.fill();
    }
  }
  const coordinates=([x,y,z])=>[Math.atan2(y,x)*180/Math.PI,Math.atan2(z,Math.hypot(x,y))*180/Math.PI];
  if(borders&&human?.state.length&&drawing.scalarMesh?.cellRings){
    const {cellRings,neighbors}=drawing.scalarMesh;
    context.beginPath();
    neighbors?.forEach((adjacent,i)=>{
      for(const j of adjacent){
        if(j<=i||human.state[i]===human.state[j]||!(human.state[i]||human.state[j]))continue;
        const edge=cellRings[i]?.filter(([x,y])=>cellRings[j]?.some(([u,v])=>
          Math.abs(y-v)<1e-6&&Math.abs(((x-u+540)%360)-180)<1e-6));
        if(edge?.length===2)trace(edge);
      }
    });
    context.strokeStyle='#25354b';context.lineWidth=1;context.stroke();
  }
  const visibleHumanLayer=humanLayer??(mode==='political'?'states':mode==='culture'?'cultures':undefined);
  if(human&&visibleHumanLayer&&drawing.scalarMesh){
    const {points,cellRings}=drawing.scalarMesh;
    if(visibleHumanLayer==='roads'){
      context.beginPath();
      for(const road of human.roads){
        const positions=road.cells.map(id=>points[id]).filter(Boolean).map(coordinates);
        trace(unwrapRing(positions));
      }
      context.strokeStyle='#a5572b';context.lineWidth=1.8;context.stroke();
    }else if(cellRings&&Object.hasOwn(assignment,visibleHumanLayer)){
      const owners=human[assignment[visibleHumanLayer]]??[];
      const territories=new Map(human[visibleHumanLayer].map(entity=>[entity.id,{color:entity.color,rings:[]}]));
      owners.forEach((id,index)=>{
        if(id&&cellRings[index])territories.get(id)?.rings.push(cellRings[index]);
      });
      for(const territory of territories.values())regions(territory.rings,territory.color+'88');
    }
  }
  if(names){
    const labels=[];
    const points=drawing.scalarMesh?.points;
    for(const entity of human?.[visibleHumanLayer==='cultures'||visibleHumanLayer==='provinces'?visibleHumanLayer:'states']??[]){
      if(points?.[entity.center])labels.push([entity.name,coordinates(points[entity.center])]);
    }
    for(const river of rivers?drawing.natural?.rivers??[]:[]){
      const line=river.lines?.[Math.floor(river.lines.length/2)];
      if(line?.length)labels.push([river.name,line[Math.floor(line.length/2)]]);
    }
    for(const lake of lakes?drawing.natural?.lakes??[]:[]){
      if(lake.rings?.[0]?.length)labels.push([lake.name,lake.rings[0][0]]);
    }
    context.save();
    context.font='12px sans-serif';context.textAlign='center';
    context.lineWidth=3;context.strokeStyle='#fff';context.fillStyle='#172734';
    const occupied=[];
    for(const [name,position] of labels){
      if(!name)continue;
      const [x,y]=point(position),half=context.measureText(name).width/2;
      if(x-half<0||x+half>width||y<12||y>height||
        occupied.some(other=>Math.abs(x-other.x)<half+other.half+4&&Math.abs(y-other.y)<13))continue;
      occupied.push({x,y,half});context.strokeText(name,x,y);context.fillText(name,x,y);
    }
    context.restore();
  }
  if(heightDraft&&drawing.scalarMesh?.cellRings){
    const raised=[],lowered=[];
    drawing.scalarMesh.cellRings.forEach((ring,i)=>{
      if(heightDraft.after[i]>heightDraft.before[i])raised.push(ring);
      if(heightDraft.after[i]<heightDraft.before[i])lowered.push(ring);
    });
    regions(raised,'#f0ac61a8');
    regions(lowered,'#4d85c9b3');
  }
  if(riverDraft){
    context.beginPath();
    for(const line of riverDraft.lines)trace(line);
    context.strokeStyle='#eb8224';
    context.lineWidth=2.5;
    context.stroke();
    riverDraft.points.forEach((position,index)=>{
      const [x,y]=point(position);
      context.fillStyle=index===riverDraft.selectedPoint?'#c52b25':'#fff4bd';
      context.fillRect(x-3,y-3,6,6);
    });
  }
}
