import {aridityIndicators} from '../climate/environment-indicators.mjs';
// Diagnostic indicators; classification thresholds remain unchanged.
export function ecologicalWaterIndicators(temperature,precipitation,water){
 const sum=a=>a.reduce((s,x)=>s+x,0),{annualPET:pet,annualAET:aet,annual:p,aridity}=aridityIndicators(precipitation,water.pet,water.aet);
 let growingPET=0,growingAET=0,streak=0,longest=0;
 for(let m=0;m<24;m++){const i=m%12;if(m<12&&temperature[i]>=5){growingPET+=water.pet[i];growingAET+=water.aet[i];}streak=water.pet[i]>0&&water.aet[i]<.5*water.pet[i]?Math.min(12,streak+1):0;longest=Math.max(longest,streak);}
 const clamp=v=>Math.max(0,Math.min(1,v));
 const freezing=temperature.reduce((s,t,m)=>s+Math.max(0,-t)*[31,28,31,30,31,30,31,31,30,31,30,31][m],0),thawing=temperature.reduce((s,t,m)=>s+Math.max(0,t)*[31,28,31,30,31,30,31,31,30,31,30,31][m],0);
 const permafrostPotential=clamp((.65*freezing-thawing)/600),wetMonths=water.soil.filter((v,m)=>v/water.capacityMm>.8&&temperature[m]>0).length;
 return {permafrostPotential,permanentIcePotential:clamp(Math.min(...(water.permanentIce??[0]))/100),wetlandPotential:clamp(wetMonths/12),annualRecharge:sum(water.recharge??[]),annualInfiltration:sum(water.infiltration??[]),meanLiquidSaturation:sum(water.rootLiquid??water.soil)/12/water.capacityMm,aridity,annualDemandSatisfaction:pet>0?aet/pet:null,growingDemandSatisfaction:growingPET>0?growingAET/growingPET:null,meanSoilSaturation:sum(water.soil)/12/water.capacityMm,consecutiveDeficitMonths:longest,snowmeltFraction:p>0?sum(water.snowmelt)/p:null,baseflowFraction:sum(water.runoff)>0?sum(water.baseflow)/sum(water.runoff):null};
}
