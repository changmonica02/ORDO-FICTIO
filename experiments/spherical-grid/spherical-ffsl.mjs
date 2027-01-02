import {prepareDualGeometry,sweptEdgePolygon,intersectSphericalPolygons,sphericalPolygonArea} from './spherical-transport-geometry.mjs';
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const n=Math.hypot(...a);return n>1e-15?a.map(v=>v/n):null;};
// Area-weighted triangle-centroid quadrature in Cartesian coordinates.
function moment(poly){
 let area=0,m=[0,0,0];
 for(let k=1;k+1<poly.length;k++){
  const tri=[poly[0],poly[k],poly[k+1]],a=sphericalPolygonArea(tri);
  const center=unit(tri.reduce((s,p)=>s.map((v,i)=>v+p[i]),[0,0,0]));
  if(!center||!a)continue;
  area+=a;for(let j=0;j<3;j++)m[j]+=a*center[j];
 }
 return {area,m};
}
function reconstruct(cache,q){
 const {points,neighbors,polygons,cellMeans}=cache,n=q.length,gradients=new Float64Array(3*n);
 for(let i=0;i<n;i++){
  const p=points[i],x=unit(cross(Math.abs(p[2])<.9?[0,0,1]:[0,1,0],p)),y=cross(p,x),mean=cellMeans[i];
  let xx=0,xy=0,yy=0,bx=0,by=0,lo=q[i],hi=q[i];
  for(const j of neighbors[i]){
   const d=cellMeans[j].map((v,k)=>v-mean[k]),u=dot(d,x),v=dot(d,y),z=q[j]-q[i];
   xx+=u*u;xy+=u*v;yy+=v*v;bx+=u*z;by+=v*z;lo=Math.min(lo,q[j]);hi=Math.max(hi,q[j]);
  }
  const det=xx*yy-xy*xy;if(!(det>1e-24))continue;
  const a=(yy*bx-xy*by)/det,b=(xx*by-xy*bx)/det,g=x.map((v,k)=>a*v+b*y[k]);
  let limiter=1;
  for(const vertex of polygons[i]){
   const d=dot(g,vertex.map((v,k)=>v-mean[k]));
   if(d>0)limiter=Math.min(limiter,(hi-q[i])/d);
   if(d<0)limiter=Math.min(limiter,(lo-q[i])/d);
  }
  for(let k=0;k<3;k++)gradients[3*i+k]=g[k]*Math.max(0,limiter);
 }
 return gradients;
}
function convex(poly){
 const center=unit(poly.reduce((s,p)=>s.map((v,i)=>v+p[i]),[0,0,0]));if(!center)return false;
 let orientation=0;
 for(let k=0;k<poly.length;k++){
  const normal=unit(cross(poly[k],poly[(k+1)%poly.length]));if(!normal)return false;
  const sign=Math.sign(dot(normal,center));if(!sign||orientation&&orientation!==sign)return false;orientation=sign;
  if(poly.some(p=>sign*dot(normal,p)<-1e-10))return false;
 }
 return true;
}
// First-order swept-edge candidate. Reject invalid geometry rather than silently
// scaling inconsistent fluxes. Edge velocities are Cartesian m/s, dt in days.
export function prepareFFSL(grid,edgeVelocity,dt,{geometry=prepareDualGeometry(grid),maxVisited=256,maxEntries=4000000,closureTolerance=1e-7}={}){
 if(!(Number.isFinite(dt)&&dt>0&&Number.isSafeInteger(maxVisited)&&maxVisited>0&&Number.isSafeInteger(maxEntries)&&maxEntries>0&&Number.isFinite(closureTolerance)&&closureTolerance>0))throw Error('Invalid FFSL controls');
 const n=grid.points.length,from=[],to=[],offsets=[0],donors=[],weights=[],moments=[],exports=new Float64Array(n),seen=new Uint32Array(n);
 let stamp=0,maxClosureError=0;
 const reject=reason=>({fallback:reason,dt});
 for(const [key,faces] of geometry.edges){
  const [i,j]=key.split(':').map(Number),a=geometry.centers[faces[0]],b=geometry.centers[faces[1]],v=edgeVelocity(i,j);
  if(!v||v.length!==3||!v.every(Number.isFinite))throw Error('Invalid edge velocity');
  const normal=unit(grid.points[j].map((x,k)=>x-grid.points[i][k]));
  const speed=dot(normal,v);if(Math.abs(speed)<1e-10)continue;
  const src=speed>0?i:j,dst=speed>0?j:i;
  let sweep;try{sweep=sweptEdgePolygon(a,b,v,dt);}catch{return reject('trajectory');}
  if(!convex(sweep))return reject('nonconvex-sweep');
  const area=sphericalPolygonArea(sweep);if(!Number.isFinite(area))return reject('invalid-area');if(area<1e-10)continue;
  const queue=[src];seen[src]=++stamp;let covered=0;
  for(let k=0;k<queue.length;k++){
   if(queue.length>maxVisited)return reject('search-budget');
   const d=queue[k],intersection=intersectSphericalPolygons(sweep,geometry.polygons[d],grid.points[d]),integral=moment(intersection),overlap=integral.area;
   if(!Number.isFinite(overlap)||overlap<0)return reject('invalid-overlap');
   if(overlap<=area*1e-13)continue;
   if(donors.length>=maxEntries)return reject('memory-budget');
   donors.push(d);weights.push(overlap);moments.push(...integral.m);exports[d]+=overlap;covered+=overlap;
   for(const neighbor of grid.neighbors[d])if(seen[neighbor]!==stamp){seen[neighbor]=stamp;queue.push(neighbor);}
  }
  const error=Math.abs(covered-area)/area;maxClosureError=Math.max(maxClosureError,error);
  if(error>closureTolerance)return reject('sweep-closure');
  from.push(src);to.push(dst);offsets.push(donors.length);
 }
 // This first-order flux form updates adjacent cells, not the sampled donors.
 // A multi-cell sweep may therefore overdraw its adjacent upstream cell.
 // Runtime checks reject such a step; do not redistribute mass after the fact.
 const cellMeans=geometry.polygons.map(poly=>{const {area,m}=moment(poly);return m.map(v=>v/area);});
 return {dt,points:grid.points,neighbors:grid.neighbors,polygons:geometry.polygons,cellMeans,moments:Float64Array.from(moments),area:grid.areas,from:Uint32Array.from(from),to:Uint32Array.from(to),offsets:Uint32Array.from(offsets),donors:Uint32Array.from(donors),weights:Float64Array.from(weights),exports,maxClosureError};
}
export function applyFFSL(cache,q,{reference=null,linear=false}={}){
 if(cache.fallback)return {fallback:cache.fallback};
 const {area,from,to,offsets,donors,weights,dt}=cache,n=area.length;
 if(q.length!==n)throw Error('Invalid FFSL state length');
 const mass=new Float64Array(n),outgoing=new Float64Array(n),net=new Float64Array(n);
 for(let i=0;i<n;i++){if(!Number.isFinite(q[i])||q[i]<0)throw Error('Invalid FFSL state');mass[i]=q[i]*area[i];}
 const gradients=linear?reconstruct(cache,q):null,highFlux=new Float64Array(from.length);
 for(let e=0;e<from.length;e++){
  let flux=0;for(let k=offsets[e];k<offsets[e+1];k++){
   const d=donors[k],w=weights[k];let value=w*q[d];
   if(gradients)for(let j=0;j<3;j++)value+=gradients[3*d+j]*(cache.moments[3*k+j]-w*cache.cellMeans[d][j]);
   flux+=value;
  }
  highFlux[e]=flux;
  if(!Number.isFinite(flux)||flux<0)return {fallback:'invalid-flux'};
  outgoing[from[e]]+=flux;net[from[e]]-=flux;net[to[e]]+=flux;
 }
 // Limit the high-order correction relative to a positive conservative
 // reference edge flux, using one shared factor per edge.
 if(reference){
  if(reference.length!==from.length)throw Error('Invalid reference flux length');
  const base=mass.slice(),positive=new Float64Array(n),negative=new Float64Array(n),delta=new Float64Array(from.length);
  for(let e=0;e<from.length;e++){
   const i=from[e],j=to[e],f=reference[e];
   if(!Number.isFinite(f)||f<0)return {fallback:'invalid-reference'};
   base[i]-=f;base[j]+=f;
   const high=highFlux[e];
   const d=delta[e]=high-f;
   if(d>=0){negative[i]+=d;positive[j]+=d;}else{positive[i]-=d;negative[j]-=d;}
  }
  const lo=new Float64Array(n),hi=new Float64Array(n);
  for(let i=0;i<n;i++){if(!Number.isFinite(base[i])||base[i]<0)return {fallback:'reference-negative'};lo[i]=negative[i]?Math.min(1,base[i]/negative[i]):1;let upper=q[i];for(const j of cache.neighbors[i])upper=Math.max(upper,q[j]);
   // Include the reference state so physical convergence is not clipped.
   hi[i]=positive[i]?Math.min(1,Math.max(0,Math.max(upper*area[i],base[i])-base[i])/positive[i]):1;}
  net.fill(0);outgoing.fill(0);
  for(let e=0;e<from.length;e++){
   const i=from[e],j=to[e],d=delta[e],alpha=d>=0?Math.min(lo[i],hi[j]):Math.min(hi[i],lo[j]),f=reference[e]+alpha*d;
   net[i]-=f;net[j]+=f;outgoing[i]+=f;
  }
 }
 const state=new Float64Array(n),convergence=new Float64Array(n);let before=0,after=0;
 for(let i=0;i<n;i++){
  if((!reference&&outgoing[i]>mass[i])||mass[i]+net[i]<0)return {fallback:'donor-export'};
  state[i]=(mass[i]+net[i])/area[i];convergence[i]=net[i]/area[i]/dt;
  before+=mass[i];after+=mass[i]+net[i];
 }
 return {state,convergence,method:linear?'spherical-ffsl-linear':'spherical-ffsl-first-order',budgetError:Math.abs(after-before)/Math.max(1,before)};
}
