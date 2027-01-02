import {isOcean} from './packDrainage.mjs';
import {monthlyWaterBalance} from './monthlyWaterBalance.mjs';
import {ecologicalWaterIndicators} from './waterIndicators.mjs';
export function preparePackWater(pack,climate,monthly,terrainByCell,preparedWater,soil=null,bedrock=null){
 const steady=['steady-picard','two-layer-block-picard'].includes(climate.parameters?.method);
 const coupled=!soil&&!!pack.sourceAreas&&climate.months.every(m=>m.landWater),waterKeys=coupled?Object.keys(climate.months[0].landWater).filter(k=>k!=='capacityMm'):[];
 const water=preparedWater?.water??pack.points.map((p,i)=>{
  const t=monthly.map(m=>m.temperature[i]),precip=monthly.map(m=>m.precipitation[i]),terrain=terrainByCell[i];
  if(soil&&!isOcean(pack,i)){const sample=field=>pack.sources[i].reduce((s,g,k)=>s+field[g]*pack.sourceAreas[i][k],0)/pack.catchmentAreas[i];return monthlyWaterBalance(t,precip,Math.asin(p[2])*180/Math.PI,{...terrain,petOverride:climate.months.map(m=>sample(m.pet)),separateIce:true,waterSteps:climate.parameters?.landWaterSteps??12,soilProfile:{depth:soil.soilDepth[i],rootable:soil.rootableFraction[i],porosity:soil.porosity[i],fieldCapacity:soil.fieldCapacity[i],wiltingPoint:soil.wiltingPoint[i],conductivity:soil.saturatedConductivity[i],rockPermeability:bedrock?.rockPermeability[i]}});}
  if(!coupled||isOcean(pack,i)||pack.sources[i].some(g=>climate.context?.oceanMask?.[g]))return monthlyWaterBalance(t,precip,Math.asin(p[2])*180/Math.PI,{...terrain,relativeHumidity:monthly.map(m=>m.relativeHumidity?.[i]),windMps:monthly.map(m=>m.windMps?.[i]),...(steady?{separateIce:true,waterSteps:climate.parameters.landWaterSteps??12,...(!isOcean(pack,i)&&pack.sourceAreas&&climate.months.every(m=>m.pet)?{petOverride:climate.months.map(m=>pack.sources[i].reduce((s,g,k)=>s+m.pet[g]*pack.sourceAreas[i][k],0)/pack.catchmentAreas[i])}:{})}:{})});
  const sample=(field)=>pack.sources[i].reduce((s,g,k)=>s+field[g]*pack.sourceAreas[i][k],0)/pack.catchmentAreas[i];
  const result={...terrain,capacityMm:sample(climate.months[0].landWater.capacityMm)};
  for(const key of waterKeys)result[key]=climate.months.map(m=>sample(m.landWater[key]));
  result.annualDeficit=result.pet.reduce((s,v,m)=>s+Math.max(0,v-result.aet[m]),0);
  result.snowAccumulationMm=result.snowChange.reduce((s,v)=>s+v,0);
  result.waterIndicators=ecologicalWaterIndicators(t,precip,result);
  result.seasonalDiagnostics={source:climate.parameters?.method==='steady-picard'?'steady-grid':'coupled-grid',maxBudgetErrorMm:Math.max(...precip.map((v,m)=>Math.abs(v-result.aet[m]-result.runoff[m]-result.storageChange[m]-result.snowChange[m]-result.groundwaterChange[m]-(result.permanentIceChange?.[m]??0))))};
  return result;
 });
 // Audit the actual routing domain separately from the atmospheric land domain.
 const waterTransferDiagnostics=preparedWater?preparedWater.waterTransferDiagnostics:climate.context?.oceanMask&&pack.sourceAreas&&climate.months.every(m=>m.landWater)?climate.months.map((m,month)=>{
  const fields=['precipitation','pet','aet','runoff'],source=Object.fromEntries(fields.map(k=>[k,0])),target={...source},excluded={...source};
  const oceanContribution={...source},absoluteDifferenceM3={...source},maxCellDifferenceMm={...source};
  let atmosphericLandEvaporationM3=0;
  let maxCellClosureMm=0,maxSamplingRoundoffMm=0,maxIntrinsicCellClosureMm=0;const covered=new Float64Array(climate.context.oceanMask.length);
  for(let i=0;i<pack.points.length;i++)for(let k=0;k<pack.sources[i].length;k++){
   const g=pack.sources[i][k],a=pack.sourceAreas[i][k];if(climate.context.oceanMask[g]){if(!isOcean(pack,i))oceanContribution.precipitation+=m.precipitation[g]*a*1000;continue;}covered[g]+=a;if(!isOcean(pack,i)&&m.landEvaporation)atmosphericLandEvaporationM3+=m.landEvaporation[g]*a*1000;
   for(const key of fields){const v=(key==='precipitation'?m.precipitation[g]:m.landWater[key][g])*a*1000;source[key]+=v;if(isOcean(pack,i))excluded[key]+=v;}
  }
  for(let i=0;i<pack.points.length;i++)if(!isOcean(pack,i)){
   for(const key of fields){
    const field=key==='precipitation'?m.precipitation:m.landWater[key],value=key==='precipitation'?monthly[month].precipitation[i]:water[i][key][month],a=pack.catchmentAreas[i];
    const sampled=pack.sources[i].reduce((sum,g,k)=>sum+field[g]*pack.sourceAreas[i][k],0)/a,diff=Math.abs(value-sampled);
    target[key]+=value*a*1000;absoluteDifferenceM3[key]+=diff*a*1000;maxCellDifferenceMm[key]=Math.max(maxCellDifferenceMm[key],diff);
   }
   const w=water[i],sampled=monthly[month].precipitation[i],exact=pack.sources[i].reduce((s,g,k)=>s+m.precipitation[g]*pack.sourceAreas[i][k],0)/pack.catchmentAreas[i];
   const roundoff=sampled-exact,isTransferred=coupled&&!pack.sources[i].some(g=>climate.context.oceanMask[g]);
   const closure=sampled-w.aet[month]-w.runoff[month]-w.storageChange[month]-w.snowChange[month]-w.groundwaterChange[month]-(w.permanentIceChange?.[month]??0);
   maxCellClosureMm=Math.max(maxCellClosureMm,Math.abs(closure));maxSamplingRoundoffMm=Math.max(maxSamplingRoundoffMm,Math.abs(roundoff));
   maxIntrinsicCellClosureMm=Math.max(maxIntrinsicCellClosureMm,Math.abs(closure-(isTransferred?roundoff:0)));
  }
  return {mode:soil?'recomputed-with-pack-soil':'grid-transfer',maxCellClosureMm,maxSamplingRoundoffMm,maxIntrinsicCellClosureMm,absoluteDifferenceM3,maxCellDifferenceMm,atmosphericLandEvaporationM3:m.landEvaporation?atmosphericLandEvaporationM3:null,oceanContributionM3:oceanContribution,sourceRepresentedM3:source,targetM3:target,excludedByRoutingM3:excluded,residualM3:Object.fromEntries(fields.map(k=>[k,target[k]-source[k]+excluded[k]-oceanContribution[k]])),unrepresentedLandCells:covered.reduce((s,a,i)=>s+(!climate.context.oceanMask[i]&&a===0?1:0),0)};
 }):null;

 return {coupled,water,waterTransferDiagnostics};
}
