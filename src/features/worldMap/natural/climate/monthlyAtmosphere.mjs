import {clamp} from '../../core/grid/sphericalField.mjs';
import {THERMAL_RESPONSE,continentalThermalGain,surfaceAirTemperature,annualThermalBaseline,landAnnualTemperature,seaAirTemperature} from './thermalResponse.mjs';
import {dailyInsolation} from './insolation.mjs';
import {MONTH_DAYS as DAYS} from './environment-indicators.mjs';
import {regionalAtmosphere} from '../atmosphere/surfaceAtmosphere.mjs';
import {seasonalThermalEquator} from './globalRainDrivers.mjs';
export function seaEquilibriumAt(context,i,month){
 const lat=context.latitude[i];
 return annualThermalBaseline(context.insolationMean[i])+THERMAL_RESPONSE.oceanGain*(dailyInsolation(lat,month)-context.insolationMean[i]);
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
 const decay=new Float64Array(n),restore=Float64Array.from(context.latitude,lat=>1/(2+8*Math.sin(lat*Math.PI/180)**2));
 for(let i=0;i<n;i++)decay[i]=Math.exp(-(rates[i]+restore[i])*dt);
 for(let step=0;step<steps;step++){
  for(let i=0;i<n;i++){
   if(oceanMask[i]){next[i]=equilibrium[i];continue;}
   let incoming=0;
   for(let e=offsets[i];e<offsets[i+1];e++)incoming+=weights[e]*state[adjacent[e]];
   const rate=rates[i]+restore[i];
   const mix=(incoming+restore[i]*equilibrium[i])/rate;
   next[i]=mix+(state[i]-mix)*decay[i];
  }
  [state,next]=[next,state];
 }
 return state;
}
export function monthlyAtmosphere(grid,context,sst,month,previous=null,{parameterized=false}={}){
 const eq=seaEquilibrium(context,month),n=grid.points.length;
 const temp=new Float32Array(n),referenceTemperature=new Float32Array(n),thermal=new Float32Array(n);
 for(let i=0;i<n;i++){
  const lat=context.latitude[i];
  if(context.oceanMask[i]){
   temp[i]=referenceTemperature[i]=seaAirTemperature(sst[i],eq[i]);
   thermal[i]=temp[i]-eq[i];continue;
  }
  const continental=1-Math.exp(-context.sea.distance[i]/800);
  const solar=.7*dailyInsolation(lat,month)+.3*dailyInsolation(lat,(month+11)%12)-context.insolationMean[i];
  const local=landAnnualTemperature(context.insolationMean[i],lat,continental)+continentalThermalGain(continental)*solar;
  referenceTemperature[i]=local;temp[i]=surfaceAirTemperature(local,grid.heights[i]);
  thermal[i]=local-eq[i];
 }
 const preliminary=regionalAtmosphere(grid,context,thermal,month,seasonalThermalEquator(grid,context,temp,month));
 const transported=advectReferenceTemperature(grid,context,referenceTemperature,preliminary.winds,month,parameterized?referenceTemperature:previous);
 for(let i=0;i<n;i++)if(!context.oceanMask[i]){
  thermal[i]=transported[i]-eq[i];referenceTemperature[i]=transported[i];
  temp[i]=surfaceAirTemperature(transported[i],grid.heights[i]);
 }
 const axis=seasonalThermalEquator(grid,context,temp,month);
 return {temperature:temp,referenceTemperature,thermalForcing:thermal,...regionalAtmosphere(grid,context,thermal,month,axis)};
}
