import {MONTH_DAYS} from '../climate/environment-indicators.mjs';
// Monthly actual water availability, with a precipitation proxy for legacy inputs.
export function vegetationWaterStress(t,p,water){
 const capacity=water.capacityMm??150;
 const actual=water.aet?.length===12&&Array.from(water.aet).every(x=>Number.isFinite(x)&&x>=0);
 const soil=water.soil?.length===12||water.rootLiquid?.length===12;
 let pulse=0,lowSupply=0,lowDemand=0,lowDays=0;
 let rootSum=0,deepSum=0,growingDays=0;
 let demand=0,supply=0,activeDays=0,stressDays=0,severity=0,dryMonths=0,severeMonths=0,streak=0,longest=0;
 const stress=Array.from(t,(temp,m)=>{
  const pet=water.evaporativeDemand?.[m]??water.pet[m],aet=actual?Math.min(pet,water.aet[m]):Math.min(pet,p[m]);
  const ratio=pet>1?aet/pet:1,saturation=soil?Math.min(1,(water.rootLiquid?water.rootLiquid[m]+.35*(water.deepLiquid?.[m]??0):water.soil[m])/Math.max(1,water.rootLiquid?(water.rootCapacityMm??capacity)+.35*(water.deepCapacityMm??0):capacity)):null;
  if(temp>5){const days=MONTH_DAYS[m];growingDays+=days;rootSum+=days*Math.max(0,Math.min(1,(water.rootLiquid?.[m]??water.soil?.[m]??0)/Math.max(1,water.rootCapacityMm??capacity)));deepSum+=days*Math.max(0,Math.min(1,(water.deepLiquid?.[m]??0)/Math.max(1,water.deepCapacityMm??0)));}
  if(temp>0){lowDays+=MONTH_DAYS[m];lowSupply+=aet;lowDemand+=pet;}
  if(temp>5){const root=Math.min(1,Math.max(0,(water.rootLiquid?.[m]??water.soil?.[m]??0)/Math.max(1,water.rootCapacityMm??capacity)));pulse+=MONTH_DAYS[m]*Math.max(ratio,root);}
  const active=temp>5&&pet>1;
  if(active){demand+=pet;supply+=aet;activeDays+=MONTH_DAYS[m];stressDays+=MONTH_DAYS[m]*(1-ratio);severity+=pet*(1-ratio)**2;}
  const dry=active&&ratio<.75&&(saturation===null||saturation<.5);
  if(dry)dryMonths++;
  if(active&&ratio<.5)severeMonths++;
  return dry;
 });
 for(let m=0;m<24;m++){streak=stress[m%12]?Math.min(12,streak+1):0;longest=Math.max(longest,streak);}
 return {grassMoisture:growingDays?pulse/growingDays:0,lowMoisture:lowDemand>1?lowSupply/lowDemand:lowDays?1:0,rootSaturation:growingDays?rootSum/growingDays:0,deepSaturation:growingDays?deepSum/growingDays:0,activeDays,stressDays,droughtSeverity:demand>1?severity/demand:0,growingSatisfaction:demand>1?supply/demand:growingDays?1:0,dryMonths,severeMonths,longestDrySeason:longest,actual};
}
