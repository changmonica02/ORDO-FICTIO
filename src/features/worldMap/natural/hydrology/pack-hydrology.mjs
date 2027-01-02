import {buildDrainageGraph} from '../../core/drainage.mjs';
// Azgaar concepts: depression routing, accumulated precipitation, lake spill,
// major tributary continuation. Entity identity / geometry is independent of Pack.
import {FieldHeap,km,dot,cross} from '../../core/grid/sphericalField.mjs';
import {toLonLat,fromLonLat,pathLength,samplePackClimate} from '../grid/spherical-pack.mjs';
import {monthlyWaterBalance} from './monthlyWaterBalance.mjs';
import {MONTH_DAYS} from '../climate/environment-indicators.mjs';
import {terrainWaterCapacity} from './terrainWaterCapacity.mjs';
import {ecologicalWaterIndicators} from './waterIndicators.mjs';
import {routePack,drainageOrder,reconnectDrainage,isOcean} from './packDrainage.mjs';
export {routePack,drainageOrder,reconnectDrainage};
import {lakeRimForBed,validateLakeLevel,lakeFootprint,discoverLakes} from './lakeGeometry.mjs';
export {lakeRimForBed,validateLakeLevel};
import {resolveRiverPath} from './riverPath.mjs';
export {resolveRiverPath};
import {prepareLakeStorageCurve,lakeLevelForStorage,lakeAreaForLevel} from './lakeStorage.mjs';
export {prepareLakeStorageCurve,lakeLevelForStorage,lakeAreaForLevel};
import {prepareBaseDrainage,prepareHydrologyTopology} from './hydrologyTopology.mjs';
export {prepareBaseDrainage,prepareHydrologyTopology};
export function deriveHydrology(pack,climate,base,{repairProjection=false,topology=null,warmStart=null,captureWarmStart=false,preparedWater=null,preparedRouting=null,baseDrainage=null}={}){
 // A prepared topology is scoped to one immutable generation input.
 if(topology&&(topology.pack!==pack||topology.base!==base||topology.repairProjection!==repairProjection))throw Error('Hydrology topology input mismatch');
 if(preparedWater&&(preparedWater.pack!==pack||preparedWater.climate!==climate))throw Error('Hydrology water input mismatch');
 const monthly=preparedWater?.monthly??samplePackClimate(pack,climate),n=pack.points.length;
 const {receiver,lakeAt,riverPaths,lakes,order,incoming,accumulatedArea,streamOrder,terrain:terrainByCell}=topology??prepareHydrologyTopology(pack,base,{repairProjection,baseDrainage});
 const coupled=!!pack.sourceAreas&&climate.months.every(m=>m.landWater),waterKeys=coupled?Object.keys(climate.months[0].landWater).filter(k=>k!=='capacityMm'):[];
 const water=preparedWater?.water??pack.points.map((p,i)=>{
  const t=monthly.map(m=>m.temperature[i]),precip=monthly.map(m=>m.precipitation[i]),terrain=terrainByCell[i];
  if(!coupled||isOcean(pack,i)||pack.sources[i].some(g=>climate.context?.oceanMask?.[g]))return monthlyWaterBalance(t,precip,Math.asin(p[2])*180/Math.PI,{...terrain,relativeHumidity:monthly.map(m=>m.relativeHumidity?.[i]),windMps:monthly.map(m=>m.windMps?.[i]),...(climate.parameters?.method==='steady-picard'?{separateIce:true,waterSteps:climate.parameters.landWaterSteps??12}:{})});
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
  const fields=['precipitation','aet','runoff'],source=Object.fromEntries(fields.map(k=>[k,0])),target={...source},excluded={...source};
  const covered=new Float64Array(climate.context.oceanMask.length);
  for(let i=0;i<pack.points.length;i++)for(let k=0;k<pack.sources[i].length;k++){
   const g=pack.sources[i][k],a=pack.sourceAreas[i][k];if(climate.context.oceanMask[g])continue;covered[g]+=a;
   for(const key of fields){const v=(key==='precipitation'?m.precipitation[g]:m.landWater[key][g])*a*1000;source[key]+=v;if(isOcean(pack,i))excluded[key]+=v;}
  }
  for(let i=0;i<pack.points.length;i++)if(!isOcean(pack,i))for(const key of fields)target[key]+=(key==='precipitation'?monthly[month].precipitation[i]:water[i][key][month])*pack.catchmentAreas[i]*1000;
  return {sourceRepresentedM3:source,targetM3:target,excludedByRoutingM3:excluded,residualM3:Object.fromEntries(fields.map(k=>[k,target[k]-source[k]+excluded[k]])),unrepresentedLandCells:covered.reduce((s,a,i)=>s+(!climate.context.oceanMask[i]&&a===0?1:0),0)};
 }):null;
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
 const basin=new Int32Array(n);for(let k=order.length-1;k>=0;k--){const i=order[k],j=receiver[i];const li=lakeAt[i];basin[i]=li>=0&&lakes[li].root===i&&lakeResults[li].closed?n+li:j<0?i:basin[j];}
 const rivers=base.rivers.map((r,index)=>{const path=riverPaths[index],mouth=path.at(-1),station=path.at(-2)??mouth,discharge=flows.map(q=>q[station]);return {id:r.id,path,streamOrder:Math.max(1,...path.slice(0,-1).map(i=>streamOrder[i])),monthlyDischargeM3s:discharge,seasonalDryMonths:discharge.filter(q=>q<.05).length,flowRegime:discharge.every(q=>q>=.05)?'perennial':discharge.some(q=>q>=.05)?'seasonal':'inactive',catchmentAreaKm2:accumulatedArea[path.at(-2)??mouth],lengthKm:pathLength(r.geometry),basinId:basin[station]>=n?'basin-'+base.lakes[basin[station]-n].id:'basin-ocean-'+pack.gridRefs[basin[station]]};});
 return {version:1,routingReused:reuse,preparedRouting:{pack,climate,water,lakeKey,receiver,lakeAt,lakeResults,storage:storage.slice(),flows,lakeSpinupYears,lakeConverged},preparedWater:{pack,climate,monthly,water,waterTransferDiagnostics},routingBudget,lakeFloorM,lakeEvaporationM3,lakeBalanceDiagnostics,waterTransferDiagnostics,receiver,order,incoming,flows,accumulatedArea,lakeAt,lakeWet,lakes:lakeResults,rivers,water,monthly,basin,...(captureWarmStart?{warmStart:{pack,base,repairProjection,storage:storage.slice()}}:{})};
}
export function generateNaturalGeography(pack,climate,seed,language='zh-TW',options={}){
 const baseDrainage=options.baseDrainage??prepareBaseDrainage(pack);
 if(baseDrainage.pack!==pack)throw Error('Base drainage input mismatch');
 const routing=baseDrainage.routing,lakes=options.lakes?structuredClone(options.lakes).map(l=>({...l,inletIds:[],outletId:null})):discoverLakes(pack,routing,seed).map((l,i)=>({...l,name:language==='zh-TW'?`湖泊 ${i+1}`:`Lake ${i+1}`})),base={version:1,rivers:[],lakes,overlays:[]};
 let h=deriveHydrology(pack,climate,base,{baseDrainage,preparedWater:options.preparedWater??null});
 if(!options.lakes){const dry=new Set(h.lakes.filter(l=>l.converged&&l.dry&&l.closed).map(l=>l.id));if(dry.size){for(let i=lakes.length-1;i>=0;i--)if(dry.has(lakes[i].id))lakes.splice(i,1);h=deriveHydrology(pack,climate,base,{preparedWater:h.preparedWater,baseDrainage});}}
 const n=pack.points.length,channel=new Uint8Array(n),indegree=new Uint16Array(n);
 const annualFlow=Float64Array.from(pack.points,(_,i)=>h.flows.reduce((s,q,m)=>s+q[i]*MONTH_DAYS[m],0)/365);
 let totalLandArea=0,landCount=0;
 for(let i=0;i<n;i++)if(!isOcean(pack,i)){totalLandArea+=pack.catchmentAreas[i];landCount++;}
 // Locate convergent terrain before seeding channels. Low-relief plains
 // and large catchments still carry rivers without a locally incised valley.
 const valleySupport=Uint8Array.from(pack.heights,(height,i)=>{
  if(isOcean(pack,i))return 0;
  let sum=0,count=0,low=height,high=height;
  for(const j of pack.neighbors[i])if(!isOcean(pack,j)){
   const h=pack.heights[j];sum+=h;count++;low=Math.min(low,h);high=Math.max(high,h);
  }
  const relief=high-low;
  return count&&(relief<80||sum/count-height>=Math.max(5,relief*.06))?1:0;
 });
 // Allow headwaters slightly uphill from a supported valley.
 const valleyDistance=new Uint8Array(n).fill(255);
 for(let k=h.order.length-1;k>=0;k--){
  const i=h.order[k],j=h.receiver[i];
  if(valleySupport[i])valleyDistance[i]=0;
  else if(j>=0&&valleyDistance[j]<2)valleyDistance[i]=valleyDistance[j]+1;
 }
 // Channel initiation is resolution-aware and permits recurring seasonal flow.
 const meanCellArea=totalLandArea/Math.max(1,landCount);
 const minimumArea=Math.max(1000,meanCellArea*1.5);
 for(let i=0;i<n;i++){
  if(isOcean(pack,i)||h.lakeAt[i]>=0||h.receiver[i]<0)continue;
  const area=h.accumulatedArea[i],wetMonths=h.flows.reduce((s,q)=>s+(q[i]>=1?1:0),0);
  const supported=valleyDistance[i]<=2||area>=minimumArea*2;
  if(area>=minimumArea&&supported&&(annualFlow[i]>=2||wetMonths>=2&&annualFlow[i]>=.25))channel[i]=1;
 }
 // Retain physically selected branches; visual density belongs to the renderer.
 // A lake outlet is seeded only if its reservoir actually releases water.
 for(let i=0;i<n;i++)if(h.lakeAt[i]>=0){
  const j=h.receiver[i];if(j>=0&&h.lakeAt[j]<0&&!isOcean(pack,j)&&h.lakes[h.lakeAt[i]].months.some((m,k)=>m.outflowM3/(MONTH_DAYS[k]*86400)>=.05)&&h.flows.some(q=>q[i]>=.05))channel[j]=1;
 }
 for(const i of h.order){const j=h.receiver[i];if(channel[i]&&j>=0&&!isOcean(pack,j)&&h.lakeAt[j]<0)channel[j]=1;}
 for(let i=0;i<n;i++){const j=h.receiver[i];if(channel[i]&&j>=0&&channel[j])indegree[j]++;}
 const cellToRiver=new Map(),ends=[],dominant=new Int32Array(n);dominant.fill(-1);
 const annual=i=>annualFlow[i];
 for(let i=0;i<n;i++){const j=h.receiver[i];if(channel[i]&&j>=0&&channel[j]&&(dominant[j]<0||annual(i)>annual(dominant[j])))dominant[j]=i;}
 for(let i=0;i<n;i++)if(channel[i]&&indegree[i]===0){
  const path=[i];let current=i,j=h.receiver[i];while(j>=0){path.push(j);if(!channel[j]||dominant[j]!==current)break;current=j;j=h.receiver[j];}
  if(path.length<2)continue;const id=`river-${seed}-${pack.keys[i]}`;ends.push(path.at(-1));
  for(const c of path.slice(0,-1))cellToRiver.set(c,id);
  base.rivers.push({id,name:language==='zh-TW'?`河流 ${base.rivers.length+1}`:`River ${base.rivers.length+1}`,notes:'',geometry:path.map(k=>toLonLat(pack.points[k])),parentId:null,sourceLakeId:null,mouthLakeId:h.lakeAt[path.at(-1)]>=0?lakes[h.lakeAt[path.at(-1)]].id:null});
 }
 for(let k=0;k<base.rivers.length;k++){const r=base.rivers[k];r.parentId=cellToRiver.get(ends[k])??null;const first=pack.findCell(r.geometry[0]);for(let li=0;li<lakes.length;li++)if(!h.lakes[li].closed&&lakes[li].bed.some(b=>{const i=pack.findCell(b.position);return h.lakeAt[i]===li&&h.receiver[i]===first&&h.flows.some(q=>q[i]>=.05);}))r.sourceLakeId=lakes[li].id;}
 // Persist the strongest channels within the authored geography contract.
 // Unselected channels still participate in physical drainage.
 const lakeVertices=lakes.reduce((sum,l)=>sum+l.bed.reduce((n,b)=>n+b.ring.length,0),0);
 let vertices=lakeVertices;
 const ranked=base.rivers.slice().sort((a,b)=>annualFlow[pack.findCell(b.geometry[0])]-annualFlow[pack.findCell(a.geometry[0])]||a.id.localeCompare(b.id));
 const selected=new Set();
 for(const r of ranked){if(selected.size>=2000)break;if(r.geometry.length>1000||vertices+r.geometry.length>100000)continue;selected.add(r.id);vertices+=r.geometry.length;}
 base.rivers=base.rivers.filter(r=>selected.has(r.id));
 for(const r of base.rivers)if(r.parentId&&!selected.has(r.parentId))r.parentId=null;
 for(const l of lakes){l.inletIds=base.rivers.filter(r=>r.mouthLakeId===l.id).map(r=>r.id);l.outletId=base.rivers.find(r=>r.sourceLakeId===l.id)?.id??null;}
 if(typeof options.onPreparedWater==='function')options.onPreparedWater(h.preparedWater);
 if(typeof options.onPreparedRouting==='function')options.onPreparedRouting(h.preparedRouting);
 return base;
}
