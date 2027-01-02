import {normalCdf,SNOW_PDD_PARAMETERS,expectedPositiveTemperature} from '../cryosphere/positiveDegreeDays.mjs';
import {MOISTURE_PARAMETERS,prepareColumnFields} from '../atmosphere/columnThermodynamics.mjs';
import {RAIN_RESPONSE,regionalRainResponse} from './rainResponse.mjs';
import {dot} from '../../core/grid/sphericalField.mjs';
import {atmosphericDiagnostics} from '../atmosphere/surfaceAtmosphere.mjs';
import {netRadiationFraction,PET_PARAMETERS,referenceWindMps} from './evapotranspiration.mjs';
import {SEASONAL_WATER_PARAMETERS} from '../cryosphere/seasonalSnow.mjs';
import {monthlySolarRadiation} from './solarRadiation.mjs';
import {MONTH_DAYS as DAYS} from './environment-indicators.mjs';
import {GLOBAL_RAIN_PARAMETERS,globalRainDrivers} from './globalRainDrivers.mjs';
const YEAR_DAYS=DAYS.reduce((a,b)=>a+b,0);
export function prepareLandWaterTerrain(grid,context){
 const n=grid.points.length,landCapacity=new Float64Array(n),slope=new Float64Array(n),gamma=new Float64Array(n);
 for(let i=0;i<n;i++)if(!context.oceanMask[i]){let w=0,h=0,s=0;for(let e=context.offsets[i];e<context.offsets[i+1];e++){const d=Math.max(1,context.distance[e])*1000,j=context.adjacent[e],dh=100*(grid.heights[i]-grid.heights[j]);w+=1/d;h+=dh/d;s+=(dh/d)**2/d;}slope[i]=w?Math.sqrt(s/w):0;const rel=w?h/w:0;landCapacity[i]=Math.max(60,Math.min(240,180-2200*slope[i]-Math.max(0,rel)*.07+Math.min(60,Math.max(0,-rel)*.12)));gamma[i]=.000665*101.3*Math.pow(Math.max(.1,(293-.0065*Math.max(0,grid.heights[i]*100))/293),5.26);}
 return {landCapacity,slope,gamma};
}
// Resolve broad mountain slopes separately from the terrain used for hydrology.
export const OROGRAPHIC_PARAMETERS=Object.freeze({diffusionKm2:20000,regionalWeight:.75});
export function regionalOrographicVelocity(grid,context,winds,local){
 const n=grid.points.length,p=OROGRAPHIC_PARAMETERS,area=grid.areas;
 let field=context.rainOrographicHeight;
 if(!field){
  field=Float64Array.from(grid.heights,(v,i)=>context.oceanMask[i]?0:Math.max(0,v*100));
  let next=new Float64Array(n);
  const rates=new Float64Array(n),coeff=context.edges.map(({i,j,d})=>{
   const k=2*(area[i]/grid.neighbors[i].length+area[j]/grid.neighbors[j].length)/(d*d);
   rates[i]+=k/area[i];rates[j]+=k/area[j];return k;
  });
  const steps=Math.max(1,Math.ceil(p.diffusionKm2*rates.reduce((a,b)=>Math.max(a,b),0)/.5)),dt=p.diffusionKm2/steps;
  for(let pass=0;pass<steps;pass++){
   next.set(field);
   for(let k=0;k<context.edges.length;k++){const {i,j}=context.edges[k],q=dt*coeff[k]*(field[j]-field[i]);next[i]+=q/area[i];next[j]-=q/area[j];}
   [field,next]=[next,field];
  }
  context.rainOrographicHeight=field;
 }
 const vertical=new Float64Array(n),weight=new Float64Array(n);
 for(const {i,j,d,ti,tj} of context.edges){
  const slope=(field[j]-field[i])/(1000*d),w=1/d;
  vertical[i]+=w*dot(winds[i],ti)*slope;
  vertical[j]-=w*dot(winds[j],tj)*slope;
  weight[i]+=w;weight[j]+=w;
 }
 return Float64Array.from(vertical,(v,i)=>p.regionalWeight*v/Math.max(weight[i],1e-12)+(1-p.regionalWeight)*local[i]);
}
export function prepareMonthlyMoistureCoefficients(grid,context,temperature,winds,month,sweeps,{singleLayer=false}={}){
 const n=grid.points.length,area=grid.areas,dt=DAYS[month]/sweeps,p=MOISTURE_PARAMETERS;
 const edges=context.edges,flux=new Float64Array(edges.length),rates=new Float64Array(n);
 // Cache geometry only: monthly eddy diffusivity depends on the current wind.
 const geometry=context.moistureMix??(context.moistureMix=Float64Array.from(edges,({i,j,d})=>(2*(area[i]/grid.neighbors[i].length+area[j]/grid.neighbors[j].length)/d)/d));
 const mix=Float64Array.from(edges,({i,j},k)=>{
  const speed=.5*(Math.hypot(...winds[i])+Math.hypot(...winds[j]));
  const activity=-Math.expm1(-speed/p.eddyWindScaleMps);
  return geometry[k]*(p.mixingKm2PerDay+p.eddyMixingKm2PerDay*activity);
 });
 const upstream=new Uint32Array(edges.length),aloftMix=singleLayer?null:new Float64Array(edges.length),aloftFlux=singleLayer?null:new Float64Array(edges.length),aloftUpstream=singleLayer?null:new Uint32Array(edges.length);
 const columns=prepareColumnFields(grid,context,temperature,{singleLayer});
 // Hypsometric thickness between representative pressure levels.
 // Remove the zonal mean thickness gradient: the background jet already
 // parameterizes it. Retain longitudinal and regional thermal anomalies.
 const thickness=singleLayer?null:Float64Array.from(temperature,(_,i)=>287.05*(273.15+.5*(columns.lower.temperature[i]+columns.upper.temperature[i]))/9.80665*Math.log(columns.lower.pressure[i]/columns.upper.pressure[i]));
 const zonalSum=new Float64Array(37),zonalArea=new Float64Array(37);
 const band=i=>Math.max(0,Math.min(36,(context.latitude[i]+90)/5));
 if(!singleLayer)for(let i=0;i<n;i++){const x=band(i),k=Math.floor(x),j=Math.min(36,k+1),f=x-k;zonalSum[k]+=area[i]*thickness[i]*(1-f);zonalArea[k]+=area[i]*(1-f);zonalSum[j]+=area[i]*thickness[i]*f;zonalArea[j]+=area[i]*f;}
 const mean=Float64Array.from(zonalSum,(v,i)=>zonalArea[i]>0?v/zonalArea[i]:NaN);
 for(let k=0;k<37;k++)if(!Number.isFinite(mean[k])){let j=0;while(j<37&&!Number.isFinite(mean[j]))j++;mean[k]=k>0?mean[k-1]:mean[j];}
 const anomaly=singleLayer?null:Float64Array.from(thickness,(v,i)=>{const x=band(i),k=Math.floor(x),f=x-k;return v-((1-f)*mean[k]+f*mean[Math.min(36,k+1)]);});
 const upperWinds=singleLayer?null:grid.points.map((point,i)=>{
  const lat=context.latitude[i],a=Math.abs(lat),east=context.bases[i].east;
  const zonal=8*Math.tanh((a-18)/12)*Math.exp(-(((a-42)/38)**2));
  const acceleration=[0,0,0],start=context.offsets[i],end=context.offsets[i+1];
  for(let e=start;e<end;e++){const j=context.adjacent[e],g=-9.80665*(anomaly[j]-anomaly[i])/Math.max(1000,context.distance[e]*1000);
   for(let k=0;k<3;k++)acceleration[k]+=2*g*context.directions[3*e+k]/Math.max(1,end-start);}
  const [x,y,z]=acceleration,[px,py,pz]=point,right=[y*pz-z*py,z*px-x*pz,x*py-y*px];
  const f=2*7.292115e-5*pz,drag=2e-5,den=drag*drag+f*f;
  const regional=acceleration.map((v,k)=>(drag*v+f*right[k])/den);
  const scale=Math.min(1,12/Math.max(1e-9,Math.hypot(...regional)));
  const wind=winds[i].map((v,k)=>.45*v+zonal*east[k]+scale*regional[k]),radial=dot(wind,point);
  return wind.map((v,k)=>v-radial*point[k]);
 });
 const dynamics=atmosphericDiagnostics(grid,context,winds);
 const orographic=regionalOrographicVelocity(grid,context,winds,dynamics.orographicVerticalVelocity);
 const terrain=context.rainOrographicHeight;
 for(let k=0;k<edges.length;k++){
  const {i,j,d,ti,tj}=edges[k],velocity=.5*(dot(winds[i],ti)-dot(winds[j],tj));
  const width=2*(area[i]/grid.neighbors[i].length+area[j]/grid.neighbors[j].length)/d;
  // Mountain barriers attenuate cross-ridge exchange, never remove water.
  // Uphill advection is already reduced by terrainAdjustedWinds; do not apply it twice.
  const relief=Math.abs(terrain[j]-terrain[i]);
  const slope=relief/Math.max(1,d*1000);
  const barrier=(1-Math.exp(-relief/1200))*(1-Math.exp(-slope/.004));
  // Along-flow mixing is stronger; upper-layer exchange is not blocked by surface ridges.
  const alignment=Math.min(1,Math.abs(velocity)/Math.max(1,.5*(Math.hypot(...winds[i])+Math.hypot(...winds[j]))));
  mix[k]*=.8+.4*alignment;
  if(!singleLayer){const speed=.5*(Math.hypot(...upperWinds[i])+Math.hypot(...upperWinds[j])),velocityU=.5*(dot(upperWinds[i],ti)-dot(upperWinds[j],tj));
   aloftMix[k]=geometry[k]*(p.mixingKm2PerDay+p.eddyMixingKm2PerDay*(-Math.expm1(-speed/p.eddyWindScaleMps)))*(.8+.4*Math.min(1,Math.abs(velocityU)/Math.max(1,speed)));}
  mix[k]*=1-.5*barrier;
  flux[k]=velocity*86.4*width;
  upstream[k]=flux[k]>=0?i:j;
  if(!singleLayer){aloftFlux[k]=.5*(dot(upperWinds[i],ti)-dot(upperWinds[j],tj))*86.4*width;
  aloftUpstream[k]=aloftFlux[k]>=0?i:j;}
  rates[i]+=Math.max(Math.max(0,flux[k])+mix[k],singleLayer?0:Math.max(0,aloftFlux[k])+aloftMix[k])/area[i];rates[j]+=Math.max(Math.max(0,-flux[k])+mix[k],singleLayer?0:Math.max(0,-aloftFlux[k])+aloftMix[k])/area[j];
 }
 let maxRate=0;for(const rate of rates)maxRate=Math.max(maxRate,rate);
 const substeps=Math.max(1,Math.ceil(dt*maxRate/p.maxExportFraction)),h=dt/substeps;
 const radiation=Float64Array.from(context.latitude,lat=>monthlySolarRadiation(lat,month)),fraction=new Float64Array(n),capacity=columns.lower.capacity,speed=new Float64Array(n);
 const {gamma}=context.landWaterTerrain??(context.landWaterTerrain=prepareLandWaterTerrain(grid,context));
 const snowFraction=new Float64Array(n),meltPotential=new Float64Array(n),petRadiation=new Float64Array(n),petWind=new Float64Array(n),petDenominator=new Float64Array(n);
 const drivers=globalRainDrivers(grid,context,temperature,winds,dynamics,month);
 const rainRates={convective:drivers.convection,frontal:drivers.fronts,orographic:Float64Array.from(orographic,v=>Math.min(2,RAIN_RESPONSE.orographicGainPerMps*Math.max(0,v)))};
 for(let i=0;i<n;i++){
  speed[i]=Math.hypot(...winds[i]);
  if(!singleLayer)fraction[i]=regionalRainResponse(dynamics.divergence[i],orographic[i],drivers.background[i],dt,drivers.subsidence[i]).fraction;
  if(!context.oceanMask[i]){
   const t=temperature[i],g=gamma[i],u=referenceWindMps(speed[i]);
   snowFraction[i]=normalCdf(-t/SNOW_PDD_PARAMETERS.sigma);
   meltPotential[i]=expectedPositiveTemperature(t)*dt*SEASONAL_WATER_PARAMETERS.meltDegreeDay;
   if(t>0){
    const es=.6108*Math.exp(17.27*t/(t+237.3)),delta=4098*es/(t+237.3)**2;
    petRadiation[i]=.408*delta*PET_PARAMETERS.netRadiationFraction*radiation[i];petWind[i]=g*900/(t+273)*u*es;petDenominator[i]=delta+g*(1+.34*u);
   }
  }
 }
 return {columns,dynamics,upperWinds,upperThicknessM:thickness,upperThicknessAnomalyM:anomaly,flux,mix,aloftMix,aloftFlux,aloftUpstream,rainRates,steadyRainDrivers:{background:GLOBAL_RAIN_PARAMETERS.basePerDay,subsidence:drivers.subsidence,orographicVelocity:orographic,stormTrack:drivers.stormTrack},upstream,substeps,h,maxRate,fraction,capacity,speed,snowFraction,meltPotential,petRadiation,petWind,petDenominator};
}
// Only scratch arrays that never escape a monthly result may be reused.
