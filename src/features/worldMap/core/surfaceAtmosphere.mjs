// Parameterized near-surface climatology, not a weather or hydrostatic solver.
import {dot,cross,unit,clamp} from '../../../../experiments/spherical-grid/geologic-fields.mjs';
export const tangent=(p,q)=>unit(q.map((x,k)=>x-p[k]*dot(p,q)));
export function localBasis(p){const east=unit(Math.abs(p[2])<.999999?[-p[1],p[0],0]:[0,1,0]);return {east,north:unit(cross(p,east))};}
export function seasonalWind(p,month=2.5,b=localBasis(p),thermalAxis=null){
 const lat=Math.asin(clamp(p[2]))*180/Math.PI,season=Math.cos(2*Math.PI*(month-6)/12),shift=thermalAxis??8*season,a=Math.abs(lat-shift),sign=Math.tanh((lat-shift)/3);
 const west=6*Math.tanh((a-30)/5)*Math.tanh((62-a)/6),polar=.5+.5*Math.tanh((a-60)/5),north=(1-polar)*(-sign*2.8*Math.tanh((30-a)/6))-polar*sign*2.5;
 return b.east.map((v,k)=>v*west+b.north[k]*north);
}

export const ATMOSPHERE_PARAMETERS=Object.freeze({pressurePerKelvin:.45,drag:1.5e-5,airDensity:1.2,rotation:7.292115e-5,maxRegionalSpeed:9,monsoonDrag:3e-5});
export function regionalAtmosphere(grid,context,thermal,month,axis=null){
 const n=grid.points.length,{bases,offsets,adjacent,distance,directions}=context,p=ATMOSPHERE_PARAMETERS;
 // Diffuse the signed seasonal thermal anomaly over a physical length scale,
 // allowing continental pressure systems to extend across coastlines.
 const diffusionKm2=180000,edgeRate=new Float64Array(adjacent.length),rates=new Float64Array(n);
 for(let i=0;i<n;i++)for(let e=offsets[i];e<offsets[i+1];e++){
  const j=adjacent[e],d=Math.max(1,distance[e]);
  const width=2*(grid.areas[i]/grid.neighbors[i].length+grid.areas[j]/grid.neighbors[j].length)/d;
  rates[i]+=(edgeRate[e]=width/(d*grid.areas[i]));
 }
 const maxRate=rates.reduce((a,v)=>Math.max(a,v),0),steps=Math.max(1,Math.ceil(diffusionKm2*maxRate/.5)),dt=diffusionKm2/steps;
 let anomaly=Float64Array.from(thermal),next=new Float64Array(n);
 for(let pass=0;pass<steps;pass++){
  for(let i=0;i<n;i++){let change=0;for(let e=offsets[i];e<offsets[i+1];e++)change+=edgeRate[e]*(anomaly[adjacent[e]]-anomaly[i]);next[i]=anomaly[i]+dt*change;}
  [anomaly,next]=[next,anomaly];
 }
 // Sea-level thermal pressure anomaly in hPa, not absolute station pressure.
 const pressureAnomaly=Float64Array.from(anomaly,t=>-p.pressurePerKelvin*t);
 // The zonal pressure belts and background winds share the same displaced axis.
 const beltPressure=Float64Array.from(grid.points,(point,i)=>{const lat=Math.asin(clamp(point[2]))*180/Math.PI,a=Math.abs(lat-(axis?.[i]??8*Math.cos(2*Math.PI*(month-6)/12)));return -5*Math.exp(-((a/12)**2))+5*Math.exp(-(((a-30)/12)**2))-4*Math.exp(-(((a-60)/12)**2));});
 const nominalShift=8*Math.cos(2*Math.PI*(month-6)/12);
 const nominalPressure=Float64Array.from(grid.points,point=>{const a=Math.abs(Math.asin(clamp(point[2]))*180/Math.PI-nominalShift);return -5*Math.exp(-((a/12)**2))+5*Math.exp(-(((a-30)/12)**2))-4*Math.exp(-(((a-60)/12)**2));});
 // Seasonal continental heating and oceanic subtropical ridges alter the
 // longitudinal pressure field, without adding a second zonal wind belt.
 const regionalPressure=Float64Array.from(anomaly,(v,i)=>{
  const lat=Math.asin(clamp(grid.points[i][2]))*180/Math.PI;
  const subtropical=Math.exp(-(((Math.abs(lat)-28)/13)**2));
  const marine=context.oceanMask?.[i]??(grid.heights[i]<0);
  return marine?2*subtropical*Math.tanh(-v/6):-.18*v*Math.exp(-((lat/35)**2));
 });
 const forcing=pressureAnomaly.map((v,i)=>v+regionalPressure[i]+beltPressure[i]-nominalPressure[i]);
 const winds=grid.points.map((point,i)=>{
  const background=seasonalWind(point,month,bases[i],nominalShift),gradient=[0,0,0],start=offsets[i],end=offsets[i+1];
  for(let e=start;e<end;e++){
   // Background wind already represents the zonal belts; add only their longitudinal displacement anomaly.
   const j=adjacent[e];
   const acceleration=-(forcing[j]-forcing[i])*100/(Math.max(1,distance[e])*1000*p.airDensity);
   for(let k=0;k<3;k++)gradient[k]+=2*directions[e*3+k]*acceleration/Math.max(1,end-start);
  }
  // Steady linear drag plus Coriolis: f changes sign across the equator.
  const f=2*p.rotation*point[2],right=cross(gradient,point);
  const tropicalWeight=Math.exp(-((Math.asin(clamp(point[2]))*180/Math.PI/35)**2));
  const drag=p.drag+(p.monsoonDrag-p.drag)*tropicalWeight,den=drag*drag+f*f;
  const regional=gradient.map((v,k)=>(drag*v+f*right[k])/den);
  const magnitude=Math.hypot(...regional),scale=magnitude>p.maxRegionalSpeed?p.maxRegionalSpeed/magnitude:1;
  return background.map((v,k)=>v+regional[k]*scale);
 });
 const terrainWinds=terrainAdjustedWinds(grid,context,winds);
 return {winds:terrainWinds,pressureAnomaly:pressureAnomaly.map((v,i)=>v+regionalPressure[i]+beltPressure[i]),...atmosphericDiagnostics(grid,context,terrainWinds)};
}

 // Terrain heights are in 100 m units; gradients are dimensionless.
export function prepareAtmosphericTerrain(grid,context){
 const {offsets,adjacent,distance,directions}=context;
 const height=i=>Math.max(0,grid.heights[i])*100;
 const slopes=grid.points.map((p,i)=>{
  const slope=[0,0,0],start=offsets[i],end=offsets[i+1];
  for(let e=start;e<end;e++){
   const g=(height(adjacent[e])-height(i))/(Math.max(1,distance[e])*1000);
   for(let k=0;k<3;k++)slope[k]+=2*g*directions[e*3+k]/Math.max(1,end-start);
  }
  const steepness=Math.hypot(...slope);if(steepness<1e-9)return {normal:[0,0,0],blocking:0};
  const normal=slope.map(v=>v/steepness);
  // Reduce cross-slope flow without blocking along-ridge or downhill flow.
  const blocking=.8*(1-Math.exp(-steepness/.015));
  return {normal,blocking};
 });
 return slopes;
}
export function terrainAdjustedWinds(grid,context,winds){
 const {offsets,adjacent,distance}=context;
 const slopes=context.atmosphericTerrain??prepareAtmosphericTerrain(grid,context);
 const adjusted=winds.map((w,i)=>{
  const {normal,blocking}=slopes[i],uphill=Math.max(0,dot(w,normal));
  const along=cross(grid.points[i],normal),parallel=dot(w,along);
  // Redirect part of blocked upslope flow along the existing ridge-parallel
  // component; symmetric head-on flow has no preferred bypass direction.
  const bypass=.5*uphill*blocking*Math.tanh(parallel/2);
  return w.map((v,k)=>v-uphill*blocking*normal[k]+bypass*along[k]);
 });
 // Parallel transport neighbours before averaging; project onto local tangent.
 return adjusted.map((w,i)=>{
  const p=grid.points[i],sum=[0,0,0];let total=0;
  for(let e=offsets[i];e<offsets[i+1];e++){
   const j=adjacent[e],q=grid.points[j],v=adjusted[j],den=1+dot(p,q);
   if(den<1e-8)continue;
   const weight=1/Math.max(1,distance[e]),factor=dot(v,p)/den;
   for(let k=0;k<3;k++)sum[k]+=weight*(v[k]-factor*(p[k]+q[k]));
   total+=weight;
  }
  const mixed=w.map((v,k)=>total ? .85*v+.15*sum[k]/total : v),radial=dot(mixed,p);
  return mixed.map((v,k)=>v-radial*p[k]);
 });
}
export function atmosphericDiagnostics(grid,context,winds){
 const n=grid.points.length,divergence=new Float64Array(n),orographicVerticalVelocity=new Float64Array(n),weights=new Float64Array(n);
 for(const e of context.edges){
  const {i,j,d,ti,tj}=e,velocity=.5*(dot(winds[i],ti)-dot(winds[j],tj));
  const width=2*(grid.areas[i]/grid.neighbors[i].length+grid.areas[j]/grid.neighbors[j].length)/d;
  const flux=velocity*width;
  divergence[i]+=flux/(grid.areas[i]*1000);divergence[j]-=flux/(grid.areas[j]*1000);
  const slope=(Math.max(0,grid.heights[j])-Math.max(0,grid.heights[i]))*100/(d*1000);
  const vertical=velocity*slope;
  orographicVerticalVelocity[i]+=vertical*width;orographicVerticalVelocity[j]+=vertical*width;
  weights[i]+=width;weights[j]+=width;
 }
 for(let i=0;i<n;i++)orographicVerticalVelocity[i]/=weights[i]||1;
 const convergence=Float64Array.from(divergence,v=>Math.max(0,-v));
 return {divergence,convergence,orographicVerticalVelocity};
}

export function summarizeAtmosphere(grid,atmosphere){
 let area=0,net=0,absolute=0,convergence=0,maxSpeed=0,maxRadial=0,maxUplift=0,minUplift=0,minPressure=Infinity,maxPressure=-Infinity;
 for(let i=0;i<grid.points.length;i++){
  const a=grid.areas[i],w=atmosphere.winds[i],d=atmosphere.divergence[i],u=atmosphere.orographicVerticalVelocity[i],p=atmosphere.pressureAnomaly[i];
  if(!(a>0)||![...w,d,u,p].every(Number.isFinite))throw Error('Invalid atmospheric field at cell '+i);
  area+=a;net+=d*a;absolute+=Math.abs(d)*a;convergence+=Math.max(0,-d)*a;
  maxSpeed=Math.max(maxSpeed,Math.hypot(...w));maxRadial=Math.max(maxRadial,Math.abs(dot(w,grid.points[i])));
  maxUplift=Math.max(maxUplift,u);minUplift=Math.min(minUplift,u);minPressure=Math.min(minPressure,p);maxPressure=Math.max(maxPressure,p);
 }
 return {meanDivergencePerSecond:net/area,relativeDivergenceClosure:Math.abs(net)/Math.max(absolute,1e-30),meanConvergencePerSecond:convergence/area,maxOrographicUpliftMps:maxUplift,minOrographicVelocityMps:minUplift,maxWindMps:maxSpeed,maxRadialWindMps:maxRadial,minPressureAnomalyHpa:minPressure,maxPressureAnomalyHpa:maxPressure};
}
