import {RADIUS_KM} from '../grid/grid.mjs';
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const unit=a=>{const n=Math.hypot(...a);if(!(n>1e-15))throw Error('Degenerate spherical vector');return a.map(v=>v/n);};
export function sphericalPolygonArea(poly){
 if(poly.length<3)return 0;
 const a=poly[0];let area=0;
 for(let i=1;i+1<poly.length;i++){const b=poly[i],c=poly[i+1];area+=2*Math.atan2(dot(a,cross(b,c)),1+dot(a,b)+dot(b,c)+dot(c,a));}
 return Math.abs(area)*RADIUS_KM**2;
}
export function prepareDualGeometry(grid){
 const {points,triangles}=grid,incident=points.map(()=>[]),edges=new Map();
 const centers=triangles.map((f,t)=>{
  const [a,b,c]=f.map(i=>points[i]);let v=unit(cross(sub(b,a),sub(c,a)));if(dot(v,a)<0)v=v.map(x=>-x);
  for(let k=0;k<3;k++){const i=f[k],j=f[(k+1)%3];incident[i].push(t);const key=Math.min(i,j)+':'+Math.max(i,j);if(!edges.has(key))edges.set(key,[]);edges.get(key).push(t);}
  return v;
 });
 const polygons=points.map((a,i)=>{
  const x=unit(cross(Math.abs(a[2])<.9?[0,0,1]:[0,1,0],a)),y=cross(a,x);
  return incident[i].map(t=>centers[t]).sort((u,v)=>Math.atan2(dot(u,y),dot(u,x))-Math.atan2(dot(v,y),dot(v,x)));
 });
 let maxAreaError=0;
 for(let i=0;i<points.length;i++)maxAreaError=Math.max(maxAreaError,Math.abs(sphericalPolygonArea(polygons[i])-grid.areas[i])/grid.areas[i]);
 if(maxAreaError>1e-8)throw Error('Dual geometry area mismatch');
 for(const v of edges.values())if(v.length!==2)throw Error('Nonmanifold dual edge');
 return {polygons,centers,edges,maxAreaError};
}
// Frozen tangent velocity along a great circle, m/s and days.
export function backtracePoint(point,velocity,days){
 const radial=dot(point,velocity),v=velocity.map((x,i)=>x-radial*point[i]),speed=Math.hypot(...v);
 if(!speed)return point.slice();
 const angle=speed*86.4*days/RADIUS_KM;
 if(!Number.isFinite(angle)||Math.abs(angle)>=Math.PI/2)throw Error('Unsupported trajectory length');
 return unit(point.map((x,i)=>x*Math.cos(angle)-v[i]/speed*Math.sin(angle)));
}
// Clip a convex minor-arc polygon against inward great-circle halfspaces.
export function intersectSphericalPolygons(subject,clip,inside){
 let out=subject.slice();
 for(let k=0;k<clip.length&&out.length;k++){
  let normal=unit(cross(clip[k],clip[(k+1)%clip.length]));if(dot(normal,inside)<0)normal=normal.map(v=>-v);
  const input=out;out=[];
  for(let j=0;j<input.length;j++){
   const a=input[j],b=input[(j+1)%input.length],da=dot(normal,a),db=dot(normal,b),ina=da>=0,inb=db>=0;
   if(ina)out.push(a);
   if(ina!==inb){const t=da/(da-db);out.push(unit(a.map((v,i)=>v+(b[i]-v)*t)));}
  }
  out=out.filter((v,i)=>i===0||Math.hypot(...sub(v,out[i-1]))>1e-12);
  if(out.length>1&&Math.hypot(...sub(out[0],out[out.length-1]))<=1e-12)out.pop();
 }
 return out;
}
// A frozen-velocity edge sweep primitive. Caller must reject folded/nonconvex
// sweeps and reconcile shared donor exports before applying any mass flux.
export function sweptEdgePolygon(a,b,velocity,days){
 return [a,b,backtracePoint(b,velocity,days),backtracePoint(a,velocity,days)];
}
export function sweptCellOverlap(sweep,cell,center){
 return sphericalPolygonArea(intersectSphericalPolygons(sweep,cell,center));
}
