import {useCallback,useEffect,useRef,useState} from 'react';
import GlobalMapCanvas from './GlobalMapCanvas';
import type {GlobalMapDrawing} from '../features/worldMap/globalMapGeometry';
import type {GlobalMapDisplay} from '../features/worldMap/globalMapDisplay';
import type {HumanGeography} from '../features/worldMap/humanGeography';
import {useLanguage} from '../lib/LanguageContext';

// The texture comes from the same map renderer, not a second world or model.
export default function GlobalMapGlobe({drawing,display,human}:{drawing:GlobalMapDrawing;display:GlobalMapDisplay;human:HumanGeography}){
 const canvas=useRef<HTMLCanvasElement>(null),textureSource=useRef<HTMLCanvasElement|null>(null),render=useRef<()=>void>(()=>{}),camera=useRef({lon:0,lat:0,zoom:1}),pointers=useRef(new Map<number,[number,number]>()),[failed,setFailed]=useState(false);
 const {language}=useLanguage();
 const onFrame=useCallback((source:HTMLCanvasElement)=>{textureSource.current=source;render.current();},[]);
 useEffect(()=>{
  const el=canvas.current!,mesh=drawing.scalarMesh,gl=el.getContext('webgl2',{antialias:true,alpha:false});
  if(!mesh||!gl){setFailed(true);return;}
  const shader=(kind:number,source:string)=>{const sh=gl.createShader(kind)!;gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh)??'Shader');return sh;};
  let program:WebGLProgram|null=null,buffer:WebGLBuffer|null=null,texture:WebGLTexture|null=null,observer:ResizeObserver|undefined;
  try{
   const vs=shader(gl.VERTEX_SHADER,`#version 300 es
   in vec4 point;uniform vec3 camera;uniform vec2 aspect;out vec3 world;out vec3 normal;
   void main(){world=point.xyz;float c=cos(camera.x),s=sin(camera.x),d=cos(camera.y),t=sin(camera.y);
   vec3 p=vec3(c*world.y-s*world.x,world.z,c*world.x+s*world.y);
   p=vec3(p.x,d*p.y-t*p.z,t*p.y+d*p.z);normal=p;gl_Position=vec4(p.xy*point.w*camera.z*aspect,-p.z*.5,1.0);}`);
   const fs=shader(gl.FRAGMENT_SHADER,`#version 300 es
   precision highp float;in vec3 world;in vec3 normal;uniform sampler2D atlas;out vec4 color;
   void main(){vec3 p=normalize(world);vec2 uv=vec2(atan(p.y,p.x)/6.2831853+.5,.5-asin(clamp(p.z,-1.,1.))/3.14159265);vec3 tint=texture(atlas,uv).rgb;float light=.88+.12*max(0.,normalize(normal).z);color=vec4(tint*light,1.);}`);
   program=gl.createProgram()!;gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Globe program');
   gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
   const vertices=new Float32Array(mesh.triangles.length*12);let offset=0;
   for(const triangle of mesh.triangles)for(const i of triangle){const p=mesh.points[i];vertices.set([p[0],p[1],p[2],1+Math.max(-.012,Math.min(.018,(mesh.heights?.[i]??0)*.00022))],offset);offset+=4;}
   gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);const point=gl.getAttribLocation(program,'point');gl.enableVertexAttribArray(point);gl.vertexAttribPointer(point,4,gl.FLOAT,false,0,0);
   texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.enable(gl.DEPTH_TEST);
   const cam=gl.getUniformLocation(program,'camera'),aspect=gl.getUniformLocation(program,'aspect');
   let previous:HTMLCanvasElement|null=null;let upload=true;
   const draw=()=>{const source=textureSource.current;if(!source||!source.width)return;const r=Math.min(devicePixelRatio||1,2),w=Math.max(1,Math.round(el.clientWidth*r)),h=Math.max(1,Math.round(el.clientHeight*r));if(el.width!==w||el.height!==h){el.width=w;el.height=h;}gl.viewport(0,0,w,h);gl.clearColor(.07,.11,.16,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);if(upload||source!==previous){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);previous=source;upload=false;}const {lon,lat,zoom}=camera.current;gl.uniform3f(cam,lon,lat,zoom*.85);gl.uniform2f(aspect,Math.min(1,h/w),Math.min(1,w/h));gl.drawArrays(gl.TRIANGLES,0,vertices.length/4);el.dataset.globeReady='true';};
   render.current=()=>{upload=true;draw();};observer=new ResizeObserver(draw);observer.observe(el);draw();
   const wheel=(e:WheelEvent)=>{e.preventDefault();camera.current.zoom=Math.max(.65,Math.min(5,camera.current.zoom*Math.exp(-e.deltaY*.002)));draw();};el.addEventListener('wheel',wheel,{passive:false});
   const move=(e:PointerEvent)=>{const old=pointers.current.get(e.pointerId);if(!old)return;const next:[number,number]=[e.clientX,e.clientY],other=[...pointers.current].find(([id])=>id!==e.pointerId)?.[1];if(other){const before=Math.hypot(old[0]-other[0],old[1]-other[1]);if(before>0)camera.current.zoom=Math.max(.65,Math.min(5,camera.current.zoom*Math.hypot(next[0]-other[0],next[1]-other[1])/before));}else{camera.current.lon+=(next[0]-old[0])*.009;camera.current.lat=Math.max(-Math.PI/2,Math.min(Math.PI/2,camera.current.lat+(next[1]-old[1])*.009));}pointers.current.set(e.pointerId,next);draw();};
   el.addEventListener('pointermove',move);
   return()=>{el.removeEventListener('wheel',wheel);el.removeEventListener('pointermove',move);observer?.disconnect();gl.deleteBuffer(buffer);gl.deleteTexture(texture);gl.deleteProgram(program);render.current=()=>{};};
  }catch{setFailed(true);observer?.disconnect();gl.deleteBuffer(buffer);gl.deleteTexture(texture);gl.deleteProgram(program);}
 },[drawing.scalarMesh]);
 if(failed)return <div className="relative h-full"><GlobalMapCanvas drawing={drawing} human={human} display={display}/><p role="status" className="absolute top-2 right-2 rounded bg-[var(--color-bg)] p-2">{language==='zh-TW'?'此裝置不支援 3D，已切回平面地圖。':'3D unavailable; showing the flat map.'}</p></div>;
 return <div className="relative h-full overflow-hidden"><div aria-hidden="true" className="pointer-events-none absolute" style={{width:1024,height:512,left:-3000,top:0}}><GlobalMapCanvas drawing={drawing} display={display} human={human} onFrame={onFrame}/></div><canvas ref={canvas} aria-label="3D" tabIndex={0} className="h-full w-full touch-none cursor-grab" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);pointers.current.set(e.pointerId,[e.clientX,e.clientY]);}} onPointerUp={e=>pointers.current.delete(e.pointerId)} onPointerCancel={e=>pointers.current.delete(e.pointerId)} onLostPointerCapture={e=>pointers.current.delete(e.pointerId)} onKeyDown={e=>{if(['0','+','=','-','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const view=camera.current;if(e.key==='0')camera.current={lon:0,lat:0,zoom:1};else if(e.key==='+'||e.key==='=')view.zoom=Math.min(5,view.zoom*1.2);else if(e.key==='-')view.zoom=Math.max(.65,view.zoom/1.2);else if(e.key==='ArrowLeft'||e.key==='ArrowRight')view.lon+=(e.key==='ArrowLeft'?-.15:.15);else view.lat=Math.max(-Math.PI/2,Math.min(Math.PI/2,view.lat+(e.key==='ArrowUp'?-.15:.15)));render.current();}}}/></div>;
}
