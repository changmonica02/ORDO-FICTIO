import {isOcean} from './packDrainage.mjs';
import {lakeLevelForStorage,lakeAreaForLevel} from './lakeStorage.mjs';
import {MONTH_DAYS} from '../climate/environment-indicators.mjs';
export function solveRiverLakeRouting({pack,climate,base,repairProjection,warmStart,preparedRouting,water,coupled,receiver,lakeAt,lakes,order,n}){
 // Invert the piecewise-linear bed storage curve without changing authored bed geometry.
 const levelForStorage=(l,volume)=>lakeLevelForStorage(l.storageCurve,volume);
 // Route upstream land runoff without feeding lake state back into climate.
 const routedInputs=climate.months.map((_,m)=>Float64Array.from(pack.catchmentAreas,(a,i)=>isOcean(pack,i)?0:water[i].runoff[m]*a*1000));
 if(warmStart&&(warmStart.pack!==pack||warmStart.base!==base||warmStart.repairProjection!==repairProjection||warmStart.storage?.length!==lakes.length||!lakes.every((l,i)=>Number.isFinite(warmStart.storage[i])&&warmStart.storage[i]>=0&&warmStart.storage[i]<=l.capacityM3)))throw Error('Invalid lake warm start');
 // Reuse a solved annual cycle only when every physical routing input matches.
 const lakeKey=JSON.stringify(lakes.map(l=>[l.lake.id,l.root,l.spillM,l.lake.waterLevelM,l.lake.bed]));
 const sameArray=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
 const reuse=!!preparedRouting&&!warmStart&&preparedRouting.pack===pack&&preparedRouting.climate===climate&&preparedRouting.water===water&&preparedRouting.lakeKey===lakeKey&&sameArray(receiver,preparedRouting.receiver)&&sameArray(lakeAt,preparedRouting.lakeAt);
 const storage=warmStart?Array.from(warmStart.storage):lakes.map(l=>l.initialStorageM3),lakeResults=lakes.map(l=>({id:l.lake.id,spillM:l.spillM,areaKm2:l.areaKm2,months:[]})),flows=[];
 let lakeSpinupYears=0,lakeConverged=false;
 if(reuse){
  for(let i=0;i<lakes.length;i++){lakeResults[i]=structuredClone(preparedRouting.lakeResults[i]);storage[i]=preparedRouting.storage[i];}
  for(let m=0;m<12;m++)flows[m]=preparedRouting.flows[m];
  lakeSpinupYears=preparedRouting.lakeSpinupYears;lakeConverged=preparedRouting.lakeConverged;
 }else for(let year=0;year<24;year++){
 const start=storage.slice();
 for(let m=0;m<12;m++){
  const volume=routedInputs[m].slice();
  for(const i of order){
   const li=lakeAt[i];if(li>=0&&lakes[li].root===i){
    const l=lakes[li],initial=storage[li],input=volume[i],level=levelForStorage(l,Math.min(l.capacityM3,initial+input)),wet=l.ids.filter(j=>l.projected.get(j).floorM<level),wetArea=wet.reduce((s,j)=>s+pack.catchmentAreas[j],0),pet=wetArea>0?wet.reduce((s,j)=>s+water[j].pet[m]*pack.catchmentAreas[j],0)/wetArea:0,evapArea=lakeAreaForLevel(l.storageCurve,level);
    const evaporation=Math.min(initial+input,Math.max(0,pet)*evapArea*1000),remaining=initial+input-evaporation,outflow=Math.max(0,remaining-l.capacityM3);storage[li]=Math.max(0,remaining-outflow);volume[i]=outflow;
    lakeResults[li].months[m]={inflowM3:input,evaporationM3:evaporation,outflowM3:outflow,storageM3:storage[li],waterLevelM:levelForStorage(l,storage[li]),storageChangeM3:storage[li]-initial,balanceErrorM3:initial+input-evaporation-outflow-storage[li],dry:storage[li]<l.capacityM3*.01};
   }
   const j=receiver[i];if(j>=0)volume[j]+=volume[i];
  }
  flows[m]=Float64Array.from(volume,v=>v/(MONTH_DAYS[m]*86400));
 }
 lakeSpinupYears=year+1;
 lakeConverged=storage.every((v,i)=>Math.abs(v-start[i])<=Math.max(1,lakes[i].capacityM3*1e-5));
 if(lakeConverged)break;
 }
 // Only the final annual mean wet mask is consumed by downstream code.
 const lakeWet=new Uint8Array(n);
 for(let li=0;li<lakes.length;li++){const l=lakeResults[li];l.spinupYears=lakeSpinupYears;l.converged=lakeConverged;l.dry=l.months.every(m=>m.storageM3<=1);l.closed=l.months.every(m=>m.outflowM3<1);l.meanWaterLevelM=l.months.reduce((s,m,i)=>s+m.waterLevelM*MONTH_DAYS[i],0)/365;for(const i of lakes[li].ids)if(lakes[li].projected.get(i).floorM<l.meanWaterLevelM)lakeWet[i]=1;}
 const routingBudget=climate.months.map((_,m)=>{
  const inputM3=routedInputs[m].reduce((s,v)=>s+v,0);
  const expectedM3=coupled?pack.sources.reduce((sum,source,i)=>isOcean(pack,i)?sum:sum+source.reduce((v,g,k)=>v+climate.months[m].landWater.runoff[g]*pack.sourceAreas[i][k]*1000,0),0):inputM3;
  const outletM3=order.reduce((s,i)=>s+(receiver[i]<0?flows[m][i]*MONTH_DAYS[m]*86400:0),0);
  const evaporationM3=lakeResults.reduce((s,l)=>s+l.months[m].evaporationM3,0);
  const storageChangeM3=lakeResults.reduce((s,l)=>s+l.months[m].storageChangeM3,0);
  return {inputM3,expectedM3,transferResidualM3:inputM3-expectedM3,outletM3,evaporationM3,storageChangeM3,residualM3:inputM3-outletM3-evaporationM3-storageChangeM3};
 });
 const lakeFloorM=Float64Array.from(pack.points,(_,i)=>lakeAt[i]<0?Infinity:lakes[lakeAt[i]].projected.get(i).floorM);
 const lakeEvaporationM3=lakeResults.map(l=>({id:l.id,monthly:l.months.map(m=>m.evaporationM3)}));
 const lakeBalanceDiagnostics=lakeResults.map(l=>({id:l.id,maxMonthlyResidualM3:Math.max(...l.months.map(m=>Math.abs(m.balanceErrorM3))),annualStorageChangeM3:l.months.reduce((s,m)=>s+m.storageChangeM3,0)}));

 return {reuse,lakeKey,lakeResults,storage,flows,lakeSpinupYears,lakeConverged,lakeWet,routingBudget,lakeFloorM,lakeEvaporationM3,lakeBalanceDiagnostics};
}
