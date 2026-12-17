// All coordinates are diagram units; snap distances are measured in CSS pixels.
import {noteWavePoints,noteLineEnds,noteInsertVertex,noteRemoveVertex,validateNoteShape} from './note-diagrams.mjs';
export const geometrySnapDefaults={grid:true,vertex:true,midpoint:true,intersection:true,edge:true,path:true,angle:true};
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const around=(a,b,t)=>Math.atan2(b[1]-a[1],b[0]-a[0])+t;
export const isGeometryLine=type=>['line','arrow','polyline','wave'].includes(type);
export const geometryStrokeHasEnds=type=>type!=='wave'&&(isGeometryLine(type)||type==='curve'||type==='brace');
export function geometryArrowSegments(shape,points=shape.points){
 if(!geometryStrokeHasEnds(shape.type)||points.length<2)return [];
 const [a,b]=points,endPoint=points.at(-1);
 const {start,end}=noteLineEnds(shape);
 // The brace ends are perpendicular to its baseline.
 const offset=shape.type==='brace'?[b[1]-a[1],a[0]-b[0]]:null;
 const startFrom=offset?a.map((v,i)=>v+offset[i]):b;
 const endFrom=offset?endPoint.map((v,i)=>v+offset[i]):points.at(-2);
 return [...(start?[[startFrom,a]]:[]),...(end?[[endFrom,endPoint]]:[])];
}
export const isGeometryClosed=type=>['rect','ellipse','polygon'].includes(type);
export const geometryVertexCount=shape=>shape.type==='ellipse'?0:shape.type==='rect'?4:shape.points.length;
export const geometryControlVertexCount=shape=>shape.type==='ellipse'
 ?(shape.circleVertexCount===1||shape.circleVertexCount===2?shape.circleVertexCount:0)
 :geometryVertexCount(shape);

export function geometryWavePath(points,amplitude=.7){
 const maxCycles=Math.min(24,Math.floor(250/Math.max(1,points.length-1)));
 return points.flatMap((a,i)=>{
  if(i===points.length-1)return [a];
  const b=points[i+1],cycles=Math.max(2,Math.min(maxCycles,Math.round(distance(a,b)/8)));
  return noteWavePoints(a,b,amplitude,cycles).slice(0,-1);
 });
}

export function geometryLineStyle(shape,wave){
 const type=wave?'wave':shape.points.length>2?'polyline':'line';
 if(shape.type===type)return shape;
 const {outline,...rest}=shape;
 const {start,end}=noteLineEnds(shape);
 return validateNoteShape({...rest,type,startArrow:start,endArrow:end});
}

function polygonVertices(shape){
 if(shape.type==='rect'){
  const outline=geometryOutline(shape);
  return (outline.length===5?outline:geometryOutline({...shape,outline:undefined})).slice(0,-1);
 }
 return shape.points;
}

export const geometryEditableVertices=shape=>shape.type==='ellipse'?[]:polygonVertices(shape);

const regularPoints=(center,radius,count,angle)=>Array.from({length:count},(_,index)=>{
 const t=angle+index*2*Math.PI/count;
 return [center[0]+radius*Math.cos(t),center[1]+radius*Math.sin(t)];
});

export function geometryRegularShape(shape,count=geometryVertexCount(shape)){
 const box=geometryBounds([{...shape,hidden:false}]);
 const center=[box.x+box.w/2,box.y+box.h/2];
 const {outline,circleVertexCount,...rest}=shape;
 if(count===0){
  const radius=(box.w+box.h)/4;
  return validateNoteShape({...rest,type:'ellipse',points:[center.map(v=>v-radius),center.map(v=>v+radius)]});
 }
 const vertices=shape.type==='ellipse'?[]:polygonVertices(shape);
 // Use the stored orientation where the shape already has vertices.
 const angle=vertices.length?around(center,vertices[0],0):count===4?-3*Math.PI/4:-Math.PI/2;
 const radius=vertices.length?vertices.reduce((sum,point)=>sum+distance(center,point),0)/vertices.length:
  (box.w+box.h)/4;
 return validateNoteShape({...rest,type:'polygon',points:regularPoints(center,radius,count,angle)});
}

export function geometryChangeVertex(shape,insert,index){
 const count=geometryVertexCount(shape);
 if(isGeometryClosed(shape.type)&&((insert&&count===0)||(!insert&&count===3))){
  return geometryRegularShape(shape,insert?3:0);
 }
 const {outline,...rest}=shape;
 const line=isGeometryLine(shape.type);
 const base=line?{...rest,type:'polyline'}:{...rest,type:'polygon',points:polygonVertices(shape)};
 const vertex=insert&&line?Math.min(index,base.points.length-2):index;
 const next=(insert?noteInsertVertex:noteRemoveVertex)(base,vertex);
 if(next===base)return shape;
 if(!line)return next;
 const ends=noteLineEnds(shape);
 return geometryLineStyle({...next,startArrow:ends.start,endArrow:ends.end},shape.type==='wave');
}

export function geometrySetVertexCount(shape,count){
 if(!Number.isInteger(count)||count<0||count>100)return shape;
 if(count===geometryControlVertexCount(shape))return shape;
 if(count<3){
  const ellipse=shape.type==='ellipse'?shape:geometryRegularShape(shape,0);
  const {circleVertexCount,...rest}=ellipse;
  return count?{...rest,circleVertexCount:count}:rest;
 }
 if(shape.type==='ellipse')return geometryRegularShape(shape,count);
 let next=shape;
 while(geometryVertexCount(next)!==count){
  const size=geometryVertexCount(next);
  const points=polygonVertices(next);
  const edge=points.reduce((best,p,i)=>distance(p,points[(i+1)%size])>distance(points[best],points[(best+1)%size])?i:best,0);
  const changed=geometryChangeVertex(next,count>size,count>size?edge:size-1);
  if(changed===next)return next;
  next=changed;
 }
 return next;
}

export function geometryOutline(s,renderUnit=1){
 if(s.outline?.length)return s.outline;
 const [a,b=a,c=b]=s.points;
 if(s.type==='rect')return [a,[b[0],a[1]],b,[a[0],b[1]],a];
 if(s.type==='ellipse'){const center=lerp(a,b,.5);return Array.from({length:97},(_,i)=>{const t=i*Math.PI/48;return [center[0]+(b[0]-a[0])/2*Math.cos(t),center[1]+(b[1]-a[1])/2*Math.sin(t)];});}
 if(s.type==='curve'){
  const times=Array.from({length:49},(_,i)=>i/48);
  for(let k=0;k<2;k++){const t=(a[k]-b[k])/(a[k]-2*b[k]+c[k]);if(t>0&&t<1)times.push(t);}
  return times.sort((a,b)=>a-b).map(t=>lerp(lerp(a,b,t),lerp(b,c,t),t));
 }
 if(s.type==='wave'){
  const unit=renderUnit;
  return geometryWavePath(s.points.map(p=>p.map(v=>v*unit)),Math.max(.7,unit*.15))
   .map(p=>p.map(v=>v/unit));
 }
 if(s.type==='brace'){
  const len=distance(a,b)||1,depth=Math.min(len*.22,Math.max(1/renderUnit,len*.09)),nx=(b[1]-a[1])/len*depth,ny=-(b[0]-a[0])/len*depth;
  const p=(t,o=0)=>[a[0]+(b[0]-a[0])*t+nx*o,a[1]+(b[1]-a[1])*t+ny*o];
  const q=(a,b,c)=>Array.from({length:13},(_,i)=>lerp(lerp(a,b,i/12),lerp(b,c,i/12),i/12));
  return [...q(p(0),p(0,1),p(.13,1)),p(.36,1),...q(p(.36,1),p(.5,1),p(.5,2)),...q(p(.5,2),p(.5,1),p(.64,1)),p(.87,1),...q(p(.87,1),p(1,1),p(1))];
 }
 if(s.type==='angle'){const start=around(b,a,0),end=around(b,c,0),delta=((end-start+3*Math.PI)%(2*Math.PI))-Math.PI,r=Math.min(distance(a,b),distance(c,b))*.3;return Array.from({length:49},(_,i)=>[b[0]+r*Math.cos(start+delta*i/48),b[1]+r*Math.sin(start+delta*i/48)]);}
 if(s.type==='polygon')return [...s.points,a];
 return s.points;
}
export function geometryBounds(shapes,renderUnit=1){
 const points=[];
 for(const s of shapes){if(s.hidden)continue;const outline=geometryOutline(s,renderUnit);points.push(...outline);
  const [a,b=a]=s.points;
  if(s.type==='point'){const r=(s.radius??2.5)/renderUnit;points.push([a[0]-r,a[1]-r],[a[0]+r,a[1]+r]);}
  if(s.type==='text'){const size=(s.fontSize??12)/renderUnit,angle=(s.rotation??0)*Math.PI/180,w=Array.from(s.text??'').reduce((n,c)=>n+(/[\u0020-\u007e]/.test(c)?.6:1)*size,0);for(const [x,y] of [[0,-size],[w,-size],[w,size*.2],[0,size*.2]])points.push([a[0]+x*Math.cos(angle)-y*Math.sin(angle),a[1]+x*Math.sin(angle)+y*Math.cos(angle)]);}
  const size=(s.arrowSize??4)*(renderUnit===1?1:.55/4);
  for(const [from,to] of geometryArrowSegments(s)){
   for(const side of [-.5,.5]){
    const t=around(from,to,side);
    points.push([to[0]-size*Math.cos(t),to[1]-size*Math.sin(t)]);
   }
  }
 }
 if(!points.length)return null;
 let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;for(const p of points){x=Math.min(x,p[0]);y=Math.min(y,p[1]);r=Math.max(r,p[0]);b=Math.max(b,p[1]);}
 return {x,y,w:r-x,h:b-y};
}
export function geometryTransform(shape,{origin=[0,0],sx=1,sy=1,angle=0,dx=0,dy=0,scaleStyle=true,renderUnit=1}={}){
 const t=angle*Math.PI/180,co=Math.cos(t),si=Math.sin(t),map=([x,y])=>{const u=(x-origin[0])*sx,v=(y-origin[1])*sy;return [origin[0]+u*co-v*si+dx,origin[1]+u*si+v*co+dy];};
 const next={...shape,points:shape.points.map(map)};
 if(shape.outline||(['rect','ellipse','wave','brace','angle'].includes(shape.type)&&(angle!==0||sx!==sy||['wave','brace','angle'].includes(shape.type)&&sx!==1)))next.outline=geometryOutline(shape,renderUnit).map(map);
 if(angle){
  if(shape.type==='text')next.rotation=(shape.rotation??0)+angle;
  else next.geometryRotation=(shape.geometryRotation??0)+angle;
 }
 if(scaleStyle&& (sx!==1||sy!==1)){const factor=Math.sqrt(Math.abs(sx*sy));next.width=(shape.width??1.4)*factor;if(shape.type==='text')next.fontSize=(shape.fontSize??12)*factor;if(shape.type==='point')next.radius=(shape.radius??2.5)*factor;if(geometryStrokeHasEnds(shape.type)||shape.type==='wave')next.arrowSize=(shape.arrowSize??4)*factor;}
 return validateNoteShape(next);
}
export function geometryResize(box,handle,p,lock=false){
 const [x,y]=p,ax=handle.includes('w')?box.x+box.w:box.x,ay=handle.includes('n')?box.y+box.h:box.y;
 const horizontal=/[ew]/.test(handle),vertical=/[ns]/.test(handle);
 let sx=horizontal?Math.max(.02,Math.abs(box.w)>1e-7?(x-ax)/(handle.includes('w')?-box.w:box.w):1):1;
 let sy=vertical?Math.max(.02,Math.abs(box.h)>1e-7?(y-ay)/(handle.includes('n')?-box.h:box.h):1):1;
 if((horizontal&&vertical&&!lock)||lock==='locked'){const f=horizontal&&vertical?Math.max(.02,(Math.abs(box.w)*sx+Math.abs(box.h)*sy)/(Math.abs(box.w)+Math.abs(box.h)||1)):horizontal?sx:sy;sx=sy=f;}
 return {origin:[ax,ay],sx,sy};
}
const project=(p,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return lerp(a,b,t);};
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
function intersection(a,b,c,d){const u=[b[0]-a[0],b[1]-a[1]],v=[d[0]-c[0],d[1]-c[1]],w=[c[0]-a[0],c[1]-a[1]],den=cross(u,v);if(Math.abs(den)<1e-9)return null;const t=cross(w,v)/den,k=cross(w,u)/den;return t>=0&&t<=1&&k>=0&&k<=1?lerp(a,b,t):null;}
export function geometrySnap(p,shapes,{settings=geometrySnapDefaults,scale=1,tolerance=8,origin,grid=5,renderUnit=1}={}){
 let best=null;const priority={vertex:0,intersection:0,midpoint:1,edge:1,angle:2,grid:3,path:4};const threshold=tolerance/Math.max(scale,1e-9);
 function candidate(point,kind){const d=distance(p,point);if(d<=threshold&&(!best||priority[kind]<priority[best.kind]||priority[kind]===priority[best.kind]&&d<best.distance-1e-8))best={point,kind,distance:d};}
 const segments=[];
 for(const s of shapes){if(s.hidden)continue;const outline=geometryOutline(s,renderUnit),box=geometryBounds([s],renderUnit);
  if(settings.vertex){for(const pt of s.points)candidate(pt,'vertex');if(s.type==='rect'||s.type==='polygon')for(const pt of outline)candidate(pt,'vertex');}
  if(settings.edge&&box){const {x,y,w,h}=box;for(const pt of [[x+w/2,y+h/2],[x+w/2,y],[x+w/2,y+h],[x,y+h/2],[x+w,y+h/2]])candidate(pt,'edge');}
  for(let i=1;i<outline.length;i++){const a=outline[i-1],b=outline[i];if(settings.midpoint&&['line','arrow','polygon','polyline','rect'].includes(s.type))candidate(lerp(a,b,.5),'midpoint');if(settings.path)candidate(project(p,a,b),'path');if(settings.intersection&&distance(p,project(p,a,b))<=threshold)segments.push({a,b,s});}
 }
 if(settings.intersection)for(let i=0;i<segments.length;i++)for(let j=i+1;j<segments.length;j++){const a=segments[i],b=segments[j];if(a.s===b.s)continue;const pt=intersection(a.a,a.b,b.a,b.b);if(pt)candidate(pt,'intersection');}
 if(settings.angle&&origin){const angle=Math.round(around(origin,p,0)/(Math.PI/4))*Math.PI/4,len=distance(origin,p);candidate([origin[0]+Math.cos(angle)*len,origin[1]+Math.sin(angle)*len],'angle');}
 if(settings.grid)candidate(p.map(v=>Math.round(v/grid)*grid),'grid');
 return best??{point:p,kind:null};
}
export function geometryMoveEditableVertex(shape,index,point){
 if(shape.type!=='rect')return geometryMoveNode(shape,index,point);
 const {outline,...rest}=shape;
 return geometryMoveNode({...rest,type:'polygon',points:polygonVertices(shape)},index,point);
}
export function geometryMoveNode(shape,index,point){
 if(!shape.points[index])return shape;
 if(shape.outline&&shape.points.length===2){
  const fixed=shape.points[1-index],old=shape.points[index],len=distance(fixed,old);
  if(len>1e-8){const factor=distance(fixed,point)/len,angle=(around(fixed,point,0)-around(fixed,old,0))*180/Math.PI;return geometryTransform(shape,{origin:fixed,sx:factor,sy:factor,angle,scaleStyle:false});}
 }
 const {outline,...rest}=shape;
 return validateNoteShape({...rest,points:shape.points.map((p,i)=>i===index?point:p)});
}
export function geometryAlign(shapes,mode,renderUnit=1){
 const boxes=shapes.map(s=>geometryBounds([s],renderUnit)),whole=geometryBounds(shapes,renderUnit);if(!whole||boxes.some(b=>!b))return shapes;
 const horizontal=['left','center','right','distributeX'].includes(mode),axis=horizontal?'x':'y',size=horizontal?'w':'h';
 if(mode.startsWith('distribute')){if(shapes.length<3)return shapes;const order=boxes.map((b,i)=>i).sort((a,b)=>boxes[a][axis]-boxes[b][axis]);const sum=boxes.reduce((v,b)=>v+b[size],0),gap=(whole[size]-sum)/(shapes.length-1);let pos=whole[axis];const out=shapes.slice();for(const i of order){const delta=pos-boxes[i][axis];out[i]=geometryTransform(shapes[i],horizontal?{dx:delta}:{dy:delta});pos+=boxes[i][size]+gap;}return out;}
 const t=['center','middle'].includes(mode)?.5:['right','bottom'].includes(mode)?1:0;
 return shapes.map((s,i)=>{const d=whole[axis]+whole[size]*t-boxes[i][axis]-boxes[i][size]*t;return geometryTransform(s,horizontal?{dx:d}:{dy:d});});
}
