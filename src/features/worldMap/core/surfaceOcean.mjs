// Nexus surface circulation: wind and coastal boundary currents, followed by
// a finite-volume pressure projection on each connected spherical ocean.
import {dot,cross,unit,clamp,km,sphericalField} from '../../../../experiments/spherical-grid/geologic-fields.mjs';
import {tangent,localBasis,seasonalWind} from './surfaceAtmosphere.mjs';
export {tangent,localBasis,seasonalWind};
export function coastalOceanContext(grid,oceanMask=grid.heights.map(h=>h<0?1:0)){
 const coast=[],landAt=new Int32Array(grid.points.length);landAt.fill(-1);
 for(let i=0;i<grid.points.length;i++)if(oceanMask[i]){const land=grid.neighbors[i].filter(j=>!oceanMask[j]);if(land.length){coast.push(i);landAt[i]=land[0];}}
 const field=sphericalField(grid,coast,{allowed:i=>Boolean(oceanMask[i])});
 const normals=grid.points.map((p,i)=>{if(landAt[i]<0)return [0,0,0];const sum=[0,0,0];for(const j of grid.neighbors[i])if(!oceanMask[j]){const t=tangent(p,grid.points[j]);for(let k=0;k<3;k++)sum[k]+=t[k];}const length=Math.hypot(...sum);return length>1e-8?sum.map(v=>v/length):[0,0,0];});
 return {...field,landAt,normals};
}
export function surfaceForcing(grid,{boundaryCurrents=true,month=null,oceanMask=grid.heights.map(h=>h<0?1:0),coastalContext=null}={}){
 const coast=boundaryCurrents?(coastalContext??coastalOceanContext(grid,oceanMask)):null;
 return grid.points.map((p,i)=>{
  if(!oceanMask[i])return [0,0,0];
  const basis=localBasis(p),wind=[0,0,0];for(let m=0;m<(month===null?12:1);m++){const w=seasonalWind(p,month??m,basis);for(let k=0;k<3;k++)wind[k]+=w[k]/(month===null?12:1);}
  const right=cross(wind,p),f=p[2],v=wind.map((w,k)=>.035*(w+1.1*f*right[k])/(1+.8*f*f));
  if(coast&&coast.nearest[i]>=0){
   const source=coast.nearest[i],q=grid.points[source],normal=coast.normals[source],denom=1+dot(q,p);
   // Parallel transport the coastal tangent along the shortest spherical arc.
   const transported=denom>1e-8?normal.map((v,k)=>v-dot(normal,p)/denom*(q[k]+p[k])):[0,0,0];
   const orientation=dot(transported,basis.east),distance=coast.distance[i];
   const west=Math.max(0,-orientation)*Math.exp(-distance/350),east=Math.max(0,orientation)*Math.exp(-distance/900);
   const latitude=Math.abs(Math.asin(clamp(f))*180/Math.PI),subtropical=Math.exp(-(((latitude-30)/14)**2)),subpolar=Math.exp(-(((latitude-56)/10)**2));
   const poleward=Math.sign(f)*(subtropical-.8*subpolar)*(.55*west-.14*east);
   for(let k=0;k<3;k++)v[k]+=basis.north[k]*poleward;
  }
  return v;
 });
}
export function generateSurfaceOcean(grid,{iterations=1200,tolerance=1e-8,boundaryCurrents=true,month=null,oceanMask=grid.heights.map(h=>h<0?1:0),coastalContext=null}={}){
 if(oceanMask.length!==grid.points.length||Array.from(oceanMask).some((v,i)=>v&&grid.heights[i]>=0))throw Error('Invalid ocean mask');
 const n=grid.points.length,edges=[],forcing=surfaceForcing(grid,{boundaryCurrents,month,oceanMask,coastalContext}),degree=new Float64Array(n),counts=new Uint8Array(n),b=new Float64Array(n);
 for(let i=0;i<n;i++)if(oceanMask[i])for(const j of grid.neighbors[i])if(j>i&&oceanMask[j]){
  const d=km(grid.points[i],grid.points[j]),ti=tangent(grid.points[i],grid.points[j]),tj=tangent(grid.points[j],grid.points[i]);
  // Dual face width from the two cell areas and their center separation.
  const width=2*(grid.areas[i]/grid.neighbors[i].length+grid.areas[j]/grid.neighbors[j].length)/d;
  // Effective surface-layer opening, not full-depth ocean transport.
  const depthM=100*Math.min(-grid.heights[i],-grid.heights[j]);
  const opening=clamp(depthM/100,0.01,1),exchangeWidth=width*opening,conductance=exchangeWidth/d;
  const flux=.5*(dot(forcing[i],ti)-dot(forcing[j],tj))*exchangeWidth;
  edges.push({i,j,d,ti,tj,width,exchangeWidth,conductance,flux});b[i]+=flux;b[j]-=flux;degree[i]+=conductance;degree[j]+=conductance;counts[i]++;counts[j]++;
 }
 const pressure=new Float64Array(n),r=b.slice(),z=Float64Array.from(r,(v,i)=>v/(degree[i]||1)),p=z.slice(),ap=new Float64Array(n);
 const from=Uint32Array.from(edges,e=>e.i),to=Uint32Array.from(edges,e=>e.j);
 const conductance=Float64Array.from(edges,e=>e.conductance);
 // Land and isolated water without a wet edge are identically zero.
 const active=[];
 for(let i=0;i<n;i++)if(counts[i])active.push(i);
 const wet=Uint32Array.from(active);
 const sumdot=(x,y)=>{let sum=0;for(let k=0;k<wet.length;k++){const i=wet[k];sum+=x[i]*y[i];}return sum;};
 let rz=sumdot(r,z),initial=Math.sqrt(sumdot(b,b)),steps=0;
 for(;steps<iterations&&Math.sqrt(sumdot(r,r))>tolerance*Math.max(initial,1e-20);steps++){
  ap.fill(0);
  for(let k=0;k<from.length;k++){
   const i=from[k],j=to[k],q=(p[i]-p[j])*conductance[k];
   ap[i]+=q;ap[j]-=q;
  }
  const denom=sumdot(p,ap);if(denom<=1e-24)break;const alpha=rz/denom;
  for(let k=0;k<wet.length;k++){const i=wet[k];pressure[i]+=alpha*p[i];r[i]-=alpha*ap[i];z[i]=r[i]/(degree[i]||1);}
  const next=sumdot(r,z),beta=next/rz;for(let k=0;k<wet.length;k++){const i=wet[k];p[i]=z[i]+beta*p[i];}rz=next;
 }
 const vectors=Array.from({length:n},()=>[0,0,0]),divergence=new Float64Array(n);
 for(const e of edges){e.flux-=e.conductance*(pressure[e.i]-pressure[e.j]);divergence[e.i]+=e.flux;divergence[e.j]-=e.flux;const speed=e.flux/e.width;
  for(let k=0;k<3;k++){vectors[e.i][k]+=2*speed*e.ti[k]/(counts[e.i]||1);vectors[e.j][k]-=2*speed*e.tj[k]/(counts[e.j]||1);}
 }
 const speeds=vectors.map(v=>Math.hypot(...v));
 const relativeDivergence=initial?Math.sqrt(sumdot(divergence,divergence))/initial:0;
 let restrictedEdges=0,maxCellDivergence=0;for(const e of edges)if(e.exchangeWidth<e.width)restrictedEdges++;for(let i=0;i<n;i++)maxCellDivergence=Math.max(maxCellDivergence,Math.abs(divergence[i]));
 return {version:2,edges,vectors,oceanMask,diagnostics:{iterations:steps,relativeDivergence,converged:relativeDivergence<=tolerance,maxCellDivergence,restrictedEdges,wetEdges:edges.length,maxSpeed:speeds.reduce((a,b)=>Math.max(a,b),0),boundaryCurrents},speedUnits:'m/s (parameterized)',fluxUnits:'km m/s'};
}

// Climatological circulation proxy. Wet-edge geometry is retained, but this
// field is not a divergence-free transport solution and must not drive a
// conservative heat solver.
export function parameterizedSurfaceOcean(grid,options={}){
 const field=generateSurfaceOcean(grid,{...options,iterations:0});
 return {...field,diagnostics:{...field.diagnostics,method:'parameterized',converged:false}};
}
