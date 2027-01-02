import {oceanMoistureInput} from '../ocean/airSeaExchange.mjs';
import {moistureCondensation} from './rainResponse.mjs';
import {clamp} from '../../core/grid/sphericalField.mjs';
import {MONTH_DAYS as DAYS} from './environment-indicators.mjs';
import {prepareMonthlyMoistureCoefficients} from './moistureTransport.mjs';
export function parameterizedMoisture(grid,context,temperature,sst,winds,month,sweeps=80){
 const n=grid.points.length,area=grid.areas,dt=DAYS[month]/sweeps;
 const c=prepareMonthlyMoistureCoefficients(grid,context,temperature,winds,month,sweeps);
 // Preserve physical edge velocities; subdivide the transport interval instead of clipping donor flux.
 const from=context.edgeFrom,to=context.edgeTo,{substeps,h,maxRate}=c;
 if(!Number.isFinite(h)||h<=0||!Number.isSafeInteger(substeps)||substeps<1)throw Error('Invalid moisture transport timestep');
 const forward=new Float64Array(from.length),backward=new Float64Array(from.length);
 for(let k=0;k<from.length;k++){forward[k]=h*(Math.max(0,c.flux[k])+c.mix[k]);backward[k]=h*(Math.max(0,-c.flux[k])+c.mix[k]);}
 let water=Float64Array.from(c.capacity,v=>v*.5),next=new Float64Array(n);
 const rain=new Float64Array(n),humidity=new Float64Array(n);
 const initial=water.reduce((a,v,i)=>a+v*area[i],0),total=area.reduce((a,v)=>a+v,0);
 let oceanSource=0,recycled=0,condensed=0;
 for(let step=0;step<sweeps;step++){
  for(let i=0;i<n;i++){
   const rh=clamp(water[i]/Math.max(1e-9,c.capacity[i]),0,1);humidity[i]+=rh;
   const input=context.oceanMask[i]?oceanMoistureInput(sst[i],temperature[i],water[i],c.speed[i],dt):.15*rain[i]/Math.max(1,step);
   if(context.oceanMask[i])oceanSource+=input*area[i];else recycled+=input*area[i];
   const available=water[i]+input;
   const loss=moistureCondensation(available,c.capacity[i],c.fraction[i],dt);
   rain[i]+=loss;condensed+=loss*area[i];water[i]=available-loss;
  }
  for(let sub=0;sub<substeps;sub++){
   next.set(water);
   for(let k=0;k<from.length;k++){const i=from[k],j=to[k],q=forward[k]*water[i]-backward[k]*water[j];next[i]-=q/area[i];next[j]+=q/area[j];}
   [water,next]=[next,water];
  }
 }
 const storage=water.reduce((a,v,i)=>a+v*area[i],0);
 for(let i=0;i<n;i++)if(!Number.isFinite(rain[i])||rain[i]<0||!Number.isFinite(water[i])||water[i]<-1e-8)throw Error('Invalid parameterized moisture at '+i);
 return {precipitation:Float32Array.from(rain),relativeHumidity:Float32Array.from(humidity,v=>v/sweeps),windMps:Float32Array.from(c.speed),diagnostics:{method:'adaptive-conservative',sweeps,transportSubsteps:substeps,transportStepDays:h,maxTransportRatePerDay:maxRate,maxExportFraction:h*maxRate,meanDailyMm:condensed/total/DAYS[month],oceanEvaporationGlobalMm:oceanSource/total,landEvaporationGlobalMm:recycled/total,relativeBudgetError:Math.abs(storage-initial-oceanSource-recycled+condensed)/Math.max(1,oceanSource+recycled),waterColumnMm:storage/total}};
}
