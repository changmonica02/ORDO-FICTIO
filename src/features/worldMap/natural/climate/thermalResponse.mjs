import {CLIMATE_PARAMETERS} from './climateParameters.mjs';
export const THERMAL_RESPONSE=Object.freeze({landCoastalGain:.032,landInteriorGain:.105,oceanGain:.014,marineDecayKm:600,marineMaxBlend:.65,marineSweeps:24});
export function continentalThermalGain(continental){
 return THERMAL_RESPONSE.landCoastalGain+(THERMAL_RESPONSE.landInteriorGain-THERMAL_RESPONSE.landCoastalGain)*continental;
}
// Transport marine exposure and SST anomaly together along upstream edges.
// A fixed ocean boundary and distance decay keep the bounded iteration stable.
export function marineThermalInfluence(grid,context,sst,eq,winds){
 const n=grid.points.length,{offsets,adjacent,distance,directions,oceanMask}=context;
 let exposure=Float64Array.from(oceanMask),signal=Float64Array.from(oceanMask,(wet,i)=>wet?sst[i]-eq[i]:0);
 let nextExposure=exposure.slice(),nextSignal=signal.slice();
 const weights=new Float64Array(adjacent.length),totals=new Float64Array(n);
 for(let i=0;i<n;i++)if(!oceanMask[i]){
  for(let e=offsets[i];e<offsets[i+1];e++){
   const j=adjacent[e],k=e*3;
   const upstream=Math.max(0,-(winds[i][0]*directions[k]+winds[i][1]*directions[k+1]+winds[i][2]*directions[k+2]));
   const w=(.15+upstream)/Math.max(1,distance[e]);
   totals[i]+=w;
   const barrier=Math.exp(-Math.max(0,grid.heights[i]-Math.max(0,grid.heights[j]))*100/2500);
   weights[e]=w*Math.exp(-distance[e]/THERMAL_RESPONSE.marineDecayKm)*barrier;
  }
 }
 for(let pass=0;pass<THERMAL_RESPONSE.marineSweeps;pass++){
  for(let i=0;i<n;i++)if(!oceanMask[i]){
   let a=0,b=0;
   for(let e=offsets[i];e<offsets[i+1];e++){const j=adjacent[e],w=weights[e];a+=w*exposure[j];b+=w*signal[j];}
   nextExposure[i]=a/(totals[i]||1);nextSignal[i]=b/(totals[i]||1);
  }
  [exposure,nextExposure]=[nextExposure,exposure];[signal,nextSignal]=[nextSignal,signal];
 }
 return {exposure,signal};
}
// Preserve the existing empirical latitude calibration until numerical validation.
export function latitudeTemperatureBaseline(latitude,marine=false){
 return 28-(marine?38:45)*Math.sin(latitude*Math.PI/180)**2;
}
export function surfaceAirTemperature(referenceC,heightUnits){
 return referenceC-CLIMATE_PARAMETERS.lapseRate*Math.max(0,heightUnits)/10;
}
