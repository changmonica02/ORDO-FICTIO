import {thermalIndicators,MONTH_DAYS} from './environment-indicators.mjs';
import {rising,falling} from './ecosystem-suitability.mjs';
// Approximate thermal treeline, not a species-specific or surveyed boundary.
export function treelinePotential(t){
 const h=thermalIndicators(t);
 let days=0,heat=0;
 for(let m=0;m<12;m++)if(t[m]>5){days+=MONTH_DAYS[m];heat+=t[m]*MONTH_DAYS[m];}
 const growingMean=days?heat/days:0;
 return {growingMean,growingDays:days,treeThermalPotential:rising(growingMean,5,9)*rising(days,60,120)*rising(h.degreeDays5,100,450)};
}
// River/lake proximity alone is insufficient; require low relief and water evidence.
// Distances in km, elevations in metres, discharge in m3/s.
export function localWaterSupport({terrain,water,sources=[]}){
 const capacity=water.capacityMm??150;
 const saturation=Array.from(water.soil??[],x=>Math.max(0,Math.min(1,x/Math.max(1,capacity))));
 const wetMonths=saturation.filter(x=>x>=.85).length;
 const meanSaturation=saturation.length?saturation.reduce((a,b)=>a+b,0)/saturation.length:0;
 const slope=terrain.effectiveSlope??terrain.slope,relative=terrain.effectiveRelativeHeight??terrain.relativeHeightM;
 const lowland=falling(slope,.002,.012)*falling(relative,0,20);
 let riparian=0;
 for(const s of sources){
  const flow=s.lake?1:s.monthlyDischarge?.length===12?s.monthlyDischarge.filter(q=>q>=1).length/12:0;
  const support=flow*falling(s.distanceKm,1,20)*falling(Math.max(0,s.heightAboveM),2,20)*lowland;
  riparian=Math.max(riparian,support);
 }
 const saturationSupport=rising(wetMonths,4,9)*rising(meanSaturation,.55,.85);
 const wetlandScore=lowland*Math.max(saturationSupport,riparian*rising(meanSaturation,.45,.8));
 return {riparian,wetlandScore,wetMonths,meanSaturation,wetland:wetlandScore>=.65};
}
