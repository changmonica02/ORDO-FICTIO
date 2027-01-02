import {annualInsolation} from './insolation.mjs';
import {CLIMATE_PARAMETERS} from './climateParameters.mjs';
export const THERMAL_RESPONSE=Object.freeze({landCoastalGain:.070,landInteriorGain:.160,oceanGain:.036,marineDecayKm:600,marineMaxBlend:.65,marineSweeps:24});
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
 const x=(417-annualInsolation(latitude))/244;return 27-50*Math.sign(x)*Math.abs(x)**1.5;
}
export function surfaceAirTemperature(referenceC,heightUnits){
 return referenceC-CLIMATE_PARAMETERS.lapseRate*Math.max(0,heightUnits)/10;
}

export function continentalAnnualOffset(latitude){
 const a=Math.abs(latitude);return a<=25?7*a/25:a<=40?7*(40-a)/15:a<=60?-.4*(a-40):-8;
}
export function annualThermalBaseline(q){const x=(417-q)/244;return 27-50*Math.sign(x)*Math.abs(x)**1.5;}
export function landAnnualTemperature(q,latitude,continental){
 const t=annualThermalBaseline(q)+continental*continentalAnnualOffset(latitude);
 const x=Math.max(0,Math.min(1,(-9-t)/6));return t-2.5*x*x*(3-2*x);
}
export function seaAirTemperature(sst,equilibrium){
 const ice=Math.max(0,Math.min(1,(-equilibrium-1.8)/8));
 return sst*(1-ice)+ice*Math.min(equilibrium,sst);
}
