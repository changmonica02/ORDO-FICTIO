import {thermalIndicators,MONTH_DAYS} from '../climate/environment-indicators.mjs';
import {rising,falling} from './ecosystem-suitability.mjs';
// Approximate thermal treeline, not a species-specific or surveyed boundary.
export function treelinePotential(t){
 const h=thermalIndicators(t);
 let days=0,heat=0;
 for(let m=0;m<12;m++)if(t[m]>5){days+=MONTH_DAYS[m];heat+=t[m]*MONTH_DAYS[m];}
 const growingMean=days?heat/days:0;
 const warm=Math.min(rising(h.degreeDays5,350,1600),rising(h.cold,-25,-5)),cold=Math.min(rising(growingMean,5,9),rising(days,60,110));
 return {growingMean,growingDays:days,warm,cold,treeThermalPotential:Math.max(warm,cold)};
}
// River/lake proximity alone is insufficient; require low relief and water evidence.
// Distances in km, elevations in metres, discharge in m3/s.
export function localWaterSupport({terrain,water,sources=[]}){
 const capacity=water.capacityMm??150;
 const saturation=Array.from(water.soil??[],(x,m)=>Math.max(0,Math.min(1,(water.rootLiquid?water.rootLiquid[m]+water.deepLiquid[m]:x)/Math.max(1,capacity))));
 const wetMonths=saturation.filter(x=>x>=.85).length;
 const meanSaturation=saturation.length?saturation.reduce((a,b)=>a+b,0)/saturation.length:0;
 const slope=terrain.effectiveSlope??terrain.slope,relative=terrain.effectiveRelativeHeight??terrain.relativeHeightM;
 const lowland=falling(slope,.002,.012)*falling(relative,0,20);
 let sourceSupport=0;
 for(const s of sources){
  const flow=s.lake?1:s.monthlyDischarge?.length===12?s.monthlyDischarge.filter(q=>q>=1).length/12:0;
  const support=flow*falling(s.distanceKm,1,20)*falling(Math.max(0,s.heightAboveM),2,20);
  sourceSupport=Math.max(sourceSupport,support);
 }
 const riparian=sourceSupport*lowland;
 const groundwater=Array.from(water.groundwater??[],x=>Math.max(0,x));
 const groundwaterSupport=groundwater.length===12?rising(groundwater.reduce((a,b)=>a+b,0)/12,10,60):0;
 const saturationSupport=rising(wetMonths,4,9)*rising(meanSaturation,.55,.85);
 const wetlandScore=lowland*Math.max(saturationSupport,sourceSupport*Math.max(rising(meanSaturation,.35,.75),groundwaterSupport));
 return {riparian,wetlandScore,wetMonths,meanSaturation,wetland:wetlandScore>=.65};
}
