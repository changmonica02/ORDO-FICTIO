import {MapLabelIndex,projectGlobeLabel,labelFontSizes,labelOutlineWidth,labelPositions,labelFont,labelOrder,labelBudget,labelBounds,labelTextWidth,paintLabelText,type MapLabelCandidate} from '../features/worldMap/mapLabels';
import {mapDetailLevel,detailTextureSize} from '../features/worldMap/mapDetailLevel';
import {rotateGlobe,identityGlobe} from '../features/worldMap/globeRotation';
import {useCallback,useEffect,useRef,useState} from 'react';
import GlobalMapCanvas from './GlobalMapCanvas';
import type {GlobalMapDrawing} from '../features/worldMap/globalMapGeometry';
import type {GlobalMapDisplay} from '../features/worldMap/globalMapDisplay';
import type {HumanGeography} from '../features/worldMap/humanGeography';
import {useLanguage} from '../lib/LanguageContext';

// The texture comes from the same map renderer, not a second world or model.
export default function GlobalMapGlobe({drawing,display,human,customLayerId}:{drawing:GlobalMapDrawing;display:GlobalMapDisplay;human:HumanGeography;customLayerId?:string}){
 const canvas=useRef<HTMLCanvasElement>(null),textureSource=useRef<HTMLCanvasElement|null>(null),render=useRef<()=>void>(()=>{}),camera=useRef({rotation:identityGlobe(),zoom:1}),scheduleRender=useRef<()=>void>(()=>{}),pointers=useRef(new Map<number,[number,number]>()),[failed,setFailed]=useState(false),[detailZoom,setDetailZoom]=useState(1),[textureLimit,setTextureLimit]=useState(1024);
 const level=mapDetailLevel(detailZoom),textureWidth=detailTextureSize(level,textureLimit);
 const {language}=useLanguage();
 const labelCanvas=useRef<HTMLCanvasElement>(null),labels=useRef<MapLabelCandidate[]>([]);
 const onLabels=useCallback((items:MapLabelCandidate[])=>{labels.current=items;scheduleRender.current();},[]);
 const previousLabels=useRef(new Map<string,[number,number]>());
 const drawLabels=()=>{const el=labelCanvas.current;if(!el)return;const w=el.clientWidth,h=el.clientHeight,r=Math.min(devicePixelRatio||1,2);if(el.width!==Math.round(w*r)||el.height!==Math.round(h*r)){el.width=Math.round(w*r);el.height=Math.round(h*r);}const ctx=el.getContext('2d');if(!ctx)return;ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h);const index=new MapLabelIndex(),next=new Map<string,[number,number]>();for(const item of [...labels.current].sort(labelOrder)){const key=item.key??JSON.stringify([item.text,item.x,item.y,item.priority]);if(next.size>=labelBudget(w,h)&&item.priority<1000)continue;let placed=false;for(const font of labelFontSizes(item)){ctx.font=labelFont(item,font);const width=labelTextWidth(ctx,item.text,item.spacing);for(const position of labelPositions(item,previousLabels.current.get(key))){const p=projectGlobeLabel({...item,x:position[0],y:position[1]},camera.current.rotation,camera.current.zoom,w,h);if(!p)continue;const box=labelBounds(p.x,p.y,width,font);if(box.left<0||box.right>w||box.top<0||box.bottom>h||index.overlaps(box))continue;index.add(box);ctx.textAlign='center';ctx.textBaseline='middle';if(item.outline){ctx.lineWidth=labelOutlineWidth(font);ctx.strokeStyle=item.outline;paintLabelText(ctx,item.text,p.x,p.y,item.spacing,true);}ctx.fillStyle=item.color;paintLabelText(ctx,item.text,p.x,p.y,item.spacing);next.set(key,position);placed=true;break;}if(placed)break;}}previousLabels.current=next;};
 const atlasCache=useRef(new Map<number,{atlas:HTMLCanvasElement;labels:MapLabelCandidate[]}>());
 const cacheOwner=useRef({drawing,display,human,customLayerId});
 const releaseAtlas=(atlas:HTMLCanvasElement)=>{atlas.width=0;atlas.height=0;};
 const clearCache=()=>{for(const entry of atlasCache.current.values())releaseAtlas(entry.atlas);atlasCache.current.clear();textureSource.current=null;};
 useEffect(()=>()=>clearCache(),[]);
 const onFrame=useCallback((source:HTMLCanvasElement)=>{
  const owner=cacheOwner.current;
  if(owner.drawing!==drawing||owner.display!==display||owner.human!==human||owner.customLayerId!==customLayerId){clearCache();cacheOwner.current={drawing,display,human,customLayerId};}
  const cache=atlasCache.current;let entry=cache.get(level);
  if(!entry){entry={atlas:document.createElement('canvas'),labels:[]};}
  const atlas=entry.atlas;
  if(atlas.width!==source.width||atlas.height!==source.height){atlas.width=source.width;atlas.height=source.height;}
  const ctx=atlas.getContext('2d');if(!ctx)return;ctx.clearRect(0,0,atlas.width,atlas.height);ctx.drawImage(source,0,0);
  entry.labels=labels.current;textureSource.current=atlas;cache.delete(level);cache.set(level,entry);
  while(cache.size>2){const key=cache.keys().next().value;if(key===undefined)break;releaseAtlas(cache.get(key)!.atlas);cache.delete(key);}
  render.current();
 },[level,drawing,display,human,customLayerId]);
 useEffect(()=>{const owner=cacheOwner.current;if(owner.drawing!==drawing||owner.display!==display||owner.human!==human||owner.customLayerId!==customLayerId)return;const cache=atlasCache.current,entry=cache.get(level);if(entry){cache.delete(level);cache.set(level,entry);textureSource.current=entry.atlas;labels.current=entry.labels;render.current();}},[level,drawing,display,human,customLayerId]);

 useEffect(()=>{
  const el=canvas.current!,mesh=drawing.scalarMesh,gl=el.getContext('webgl2',{antialias:true,alpha:false});
  if(!mesh||!gl){setFailed(true);return;}
  setTextureLimit(Math.min(4096,Math.floor(gl.getParameter(gl.MAX_TEXTURE_SIZE)/Math.min(devicePixelRatio||1,2))));
  const shader=(kind:number,source:string)=>{const sh=gl.createShader(kind)!;gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh)??'Shader');return sh;};
  let program:WebGLProgram|null=null,buffer:WebGLBuffer|null=null,texture:WebGLTexture|null=null,observer:ResizeObserver|undefined;
  try{
   const vs=shader(gl.VERTEX_SHADER,`#version 300 es
   in vec4 point;uniform mat3 rotation;uniform float zoom;uniform vec2 aspect;out vec3 world;out vec3 normal;
   void main(){world=point.xyz;vec3 p=rotation*vec3(world.y,world.z,world.x);
   normal=p;gl_Position=vec4(p.xy*point.w*zoom*aspect,-p.z*.5,1.0);}`);
   const fs=shader(gl.FRAGMENT_SHADER,`#version 300 es
   precision highp float;in vec3 world;in vec3 normal;uniform sampler2D atlas;out vec4 color;
   void main(){vec3 p=normalize(world);vec2 uv=vec2(atan(p.y,p.x)/6.2831853+.5,.5-asin(clamp(p.z,-1.,1.))/3.14159265);vec3 tint=texture(atlas,uv).rgb;float light=.88+.12*max(0.,normalize(normal).z);color=vec4(tint*light,1.);}`);
   program=gl.createProgram()!;gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Globe program');
   gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
   const vertices=new Float32Array(mesh.triangles.length*12);let offset=0;
   for(const triangle of mesh.triangles)for(const i of triangle){const p=mesh.points[i];vertices.set([p[0],p[1],p[2],1+Math.max(-.012,Math.min(.018,(mesh.heights?.[i]??0)*.00022))],offset);offset+=4;}
   gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);const point=gl.getAttribLocation(program,'point');gl.enableVertexAttribArray(point);gl.vertexAttribPointer(point,4,gl.FLOAT,false,0,0);
   texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.enable(gl.DEPTH_TEST);
   const cam=gl.getUniformLocation(program,'rotation'),zoomUniform=gl.getUniformLocation(program,'zoom'),aspect=gl.getUniformLocation(program,'aspect');
   let previous:HTMLCanvasElement|null=null;let upload=true;
   const draw=()=>{const source=textureSource.current;if(!source||!source.width)return;const r=Math.min(devicePixelRatio||1,2),w=Math.max(1,Math.round(el.clientWidth*r)),h=Math.max(1,Math.round(el.clientHeight*r));if(el.width!==w||el.height!==h){el.width=w;el.height=h;}gl.viewport(0,0,w,h);gl.clearColor(.07,.11,.16,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);if(upload||source!==previous){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);previous=source;upload=false;}const {rotation,zoom}=camera.current;gl.uniformMatrix3fv(cam,false,rotation);gl.uniform1f(zoomUniform,zoom*.85);gl.uniform2f(aspect,Math.min(1,h/w),Math.min(1,w/h));gl.drawArrays(gl.TRIANGLES,0,vertices.length/4);el.dataset.globeReady='true';drawLabels();};
   let frame=0;const schedule=()=>{setDetailZoom(2**mapDetailLevel(camera.current.zoom));if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});};scheduleRender.current=schedule;
   render.current=()=>{upload=true;schedule();};observer=new ResizeObserver(schedule);observer.observe(el);schedule();
   const wheel=(e:WheelEvent)=>{e.preventDefault();camera.current.zoom=Math.max(.65,Math.min(32,camera.current.zoom*Math.exp(-e.deltaY*.002)));schedule();};el.addEventListener('wheel',wheel,{passive:false});
   const move=(e:PointerEvent)=>{const old=pointers.current.get(e.pointerId);if(!old)return;const next:[number,number]=[e.clientX,e.clientY],other=[...pointers.current].find(([id])=>id!==e.pointerId)?.[1];if(other){const before=Math.hypot(old[0]-other[0],old[1]-other[1]);if(before>0)camera.current.zoom=Math.max(.65,Math.min(32,camera.current.zoom*Math.hypot(next[0]-other[0],next[1]-other[1])/before));}else{const scale=2/Math.max(1,Math.min(el.clientWidth,el.clientHeight)*camera.current.zoom*.85);camera.current.rotation=rotateGlobe(camera.current.rotation,(next[0]-old[0])*scale,(old[1]-next[1])*scale);}pointers.current.set(e.pointerId,next);schedule();};
   el.addEventListener('pointermove',move);
   return()=>{el.removeEventListener('wheel',wheel);el.removeEventListener('pointermove',move);observer?.disconnect();cancelAnimationFrame(frame);gl.deleteBuffer(buffer);gl.deleteTexture(texture);gl.deleteProgram(program);render.current=()=>{};scheduleRender.current=()=>{};};
  }catch{setFailed(true);observer?.disconnect();gl.deleteBuffer(buffer);gl.deleteTexture(texture);gl.deleteProgram(program);}
 },[drawing.scalarMesh]);
 if(failed)return <div className="relative h-full"><GlobalMapCanvas drawing={drawing} human={human} customLayerId={customLayerId} showHuman={!!customLayerId} display={display}/><p role="status" className="absolute top-2 right-2 rounded bg-[var(--color-bg)] p-2">{language==='zh-TW'?'此裝置不支援 3D，已切回平面地圖。':'3D unavailable; showing the flat map.'}</p></div>;
 return <div className="relative h-full overflow-hidden"><div aria-hidden="true" className="pointer-events-none absolute" style={{width:textureWidth,height:textureWidth/2,left:-textureWidth-100,top:0}}><GlobalMapCanvas drawing={drawing} display={display} human={human} customLayerId={customLayerId} showHuman={!!customLayerId} detailZoom={detailZoom} onLabels={onLabels} onFrame={onFrame}/></div><canvas ref={canvas} aria-label="3D" tabIndex={0} className="h-full w-full touch-none cursor-grab select-none" style={{WebkitTouchCallout:"none"}} onDragStart={e=>e.preventDefault()} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);pointers.current.set(e.pointerId,[e.clientX,e.clientY]);}} onPointerUp={e=>pointers.current.delete(e.pointerId)} onPointerCancel={e=>pointers.current.delete(e.pointerId)} onLostPointerCapture={e=>pointers.current.delete(e.pointerId)} onKeyDown={e=>{if(['0','+','=','-','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const view=camera.current;if(e.key==='0')camera.current={rotation:identityGlobe(),zoom:1};else if(e.key==='+'||e.key==='=')view.zoom=Math.min(32,view.zoom*1.2);else if(e.key==='-')view.zoom=Math.max(.65,view.zoom/1.2);else view.rotation=rotateGlobe(view.rotation,e.key==='ArrowLeft'?-.15:e.key==='ArrowRight'?.15:0,e.key==='ArrowUp'?.15:e.key==='ArrowDown'?-.15:0);scheduleRender.current();}}}/><canvas ref={labelCanvas} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full"/></div>;
}
