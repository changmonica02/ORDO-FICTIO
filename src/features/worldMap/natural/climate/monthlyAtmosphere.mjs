import {clamp} from '../../core/grid/sphericalField.mjs';
import {THERMAL_RESPONSE,continentalThermalGain,marineThermalInfluence,latitudeTemperatureBaseline,surfaceAirTemperature} from './thermalResponse.mjs';
import {dailyInsolation} from './insolation.mjs';
import {MONTH_DAYS as DAYS} from './environment-indicators.mjs';
import {regionalAtmosphere} from '../atmosphere/surfaceAtmosphere.mjs';
import {seasonalThermalEquator} from './globalRainDrivers.mjs';
export function seaEquilibriumAt(context,i,month){
 const lat=context.latitude[i];
 return clamp(latitudeTemperatureBaseline(lat,true)+THERMAL_RESPONSE.oceanGain*(dailyInsolation(lat,month)-context.insolationMean[i]),-1.8,33);
}
export function seaEquilibrium(context,month){
 return Float64Array.from(context.latitude,(_,i)=>seaEquilibriumAt(context,i,month));
}
// Remove the local annual thermal baseline to isolate seasonal land-sea
// contrast while retaining persistent SST anomalies relative to radiative equilibrium.
// Bounded upstream relaxation of reference-height air temperature.
// This is a climatological tracer approximation, not a closed energy budget.
export function advectReferenceTemperature(grid,context,target,winds,month,previous){
 const n=target.length,{offsets,adjacent,distance,directions,oceanMask}=context;
 const equilibrium=Float64Array.from(target),weights=new Float64Array(adjacent.length),rates=new Float64Array(n);
 for(let i=0;i<n;i++)if(!oceanMask[i]){
  const h=Math.max(0,grid.heights[i]);
  for(let e=offsets[i];e<offsets[i+1];e++){
   const j=adjacent[e],k=e*3;
   const upstream=Math.max(0,-(winds[i][0]*directions[k]+winds[i][1]*directions[k+1]+winds[i][2]*directions[k+2]));
   const barrier=Math.exp(-Math.abs(h-Math.max(0,grid.heights[j]))*100/2500);
   const rate=upstream*86.4/Math.max(1,distance[e])*barrier/Math.max(1,offsets[i+1]-offsets[i]);
   weights[e]=rate;rates[i]+=rate;
  }
 }
 let state=Float64Array.from(previous??target),next=state.slice();
 for(let i=0;i<n;i++)if(oceanMask[i])state[i]=equilibrium[i];
 const days=DAYS[month],steps=days*2,dt=days/steps;
 const decay=new Float64Array(n),restore=1/12;
 for(let i=0;i<n;i++)decay[i]=Math.exp(-(rates[i]+restore)*dt);
 for(let step=0;step<steps;step++){
  for(let i=0;i<n;i++){
   if(oceanMask[i]){next[i]=equilibrium[i];continue;}
   let incoming=0;
   for(let e=offsets[i];e<offsets[i+1];e++)incoming+=weights[e]*state[adjacent[e]];
   const rate=rates[i]+restore;
   const mix=(incoming+restore*equilibrium[i])/rate;
   next[i]=mix+(state[i]-mix)*decay[i];
  }
  [state,next]=[next,state];
 }
 return state;
}
export function monthlyAtmosphere(grid,context,sst,month,previous=null,{parameterized=false}={}){
 const oceanReference=seaEquilibrium(context,month);
 const n=grid.points.length,temp=new Float32Array(n),referenceTemperature=new Float32Array(n),thermal=new Float32Array(n),eq=oceanReference;
 for(let i=0;i<n;i++){
  if(context.oceanMask[i]){temp[i]=referenceTemperature[i]=sst[i];thermal[i]=sst[i]-eq[i];continue;}
  const lat=context.latitude[i],continental=1-Math.exp(-context.sea.distance[i]/800),j=context.sea.nearest[i];
  const mean=latitudeTemperatureBaseline(lat),solar=dailyInsolation(lat,month)-context.insolationMean[i];
  const local=mean+continentalThermalGain(continental)*solar;
  const maritime=(j>=0?sst[j]:eq[i]),blend=.65*Math.exp(-context.sea.distance[i]/600);
  const seaLevel=local*(1-blend)+maritime*blend;
  referenceTemperature[i]=seaLevel;
  temp[i]=surfaceAirTemperature(seaLevel,grid.heights[i]);
  // A nearby sea's temperature is used for coastal air temperature, but
  // pressure forcing retains the inland seasonal heating signal.
  const landAnomaly=local-mean;
  const oceanSeason=eq[i]-latitudeTemperatureBaseline(lat,true);
  const marineAnomaly=j>=0?sst[j]-eq[j]:0;
  thermal[i]=(1-blend)*(landAnomaly-oceanSeason)+blend*marineAnomaly;
 }
 const preliminary=regionalAtmosphere(grid,context,thermal,month,seasonalThermalEquator(grid,context,temp,month));
 const marine=marineThermalInfluence(grid,context,sst,eq,preliminary.winds);
 for(let i=0;i<n;i++)if(!context.oceanMask[i]){
  const lat=context.latitude[i],continental=1-marine.exposure[i];
  const mean=latitudeTemperatureBaseline(lat),solar=dailyInsolation(lat,month)-context.insolationMean[i];
  const local=mean+continentalThermalGain(continental)*solar;
  const blend=THERMAL_RESPONSE.marineMaxBlend*marine.exposure[i];
  // Local marine equilibrium plus transported anomaly, not a remote cell's latitude baseline.
  const seaLevel=local*(1-blend)+eq[i]*blend+THERMAL_RESPONSE.marineMaxBlend*marine.signal[i];
  referenceTemperature[i]=seaLevel;
  temp[i]=surfaceAirTemperature(seaLevel,grid.heights[i]);
  thermal[i]=(1-blend)*(local-mean-(eq[i]-latitudeTemperatureBaseline(lat,true)))+THERMAL_RESPONSE.marineMaxBlend*marine.signal[i];
 }
 const adjusted=regionalAtmosphere(grid,context,thermal,month,seasonalThermalEquator(grid,context,temp,month));
 const transported=advectReferenceTemperature(grid,context,referenceTemperature,adjusted.winds,month,parameterized?referenceTemperature:previous);
 for(let i=0;i<n;i++)if(!context.oceanMask[i]){
  thermal[i]+=transported[i]-referenceTemperature[i];
  referenceTemperature[i]=transported[i];
  temp[i]=surfaceAirTemperature(transported[i],grid.heights[i]);
 }
 const axis=seasonalThermalEquator(grid,context,temp,month);
 return {temperature:temp,referenceTemperature,thermalForcing:thermal,...regionalAtmosphere(grid,context,thermal,month,axis)};
}
