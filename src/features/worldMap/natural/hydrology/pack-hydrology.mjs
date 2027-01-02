import {preparePackWater} from './packWaterTransfer.mjs';
import {solveRiverLakeRouting} from './riverLakeRouting.mjs';
import {generateRiverEntities} from './riverGeneration.mjs';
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
export function deriveHydrology(pack,climate,base,{repairProjection=false,topology=null,warmStart=null,captureWarmStart=false,preparedWater=null,preparedRouting=null,baseDrainage=null,soil=null,bedrock=null}={}){
 // A prepared topology is scoped to one immutable generation input.
 if(topology&&(topology.pack!==pack||topology.base!==base||topology.repairProjection!==repairProjection))throw Error('Hydrology topology input mismatch');
 if(preparedWater&&(preparedWater.pack!==pack||preparedWater.climate!==climate))throw Error('Hydrology water input mismatch');
 const monthly=preparedWater?.monthly??samplePackClimate(pack,climate),n=pack.points.length;
 const {receiver,lakeAt,riverPaths,lakes,order,incoming,accumulatedArea,streamOrder,terrain:terrainByCell}=topology??prepareHydrologyTopology(pack,base,{repairProjection,baseDrainage});
 const {coupled,water,waterTransferDiagnostics}=preparePackWater(pack,climate,monthly,terrainByCell,preparedWater,soil,bedrock);
 const {reuse,lakeKey,lakeResults,storage,flows,lakeSpinupYears,lakeConverged,lakeWet,routingBudget,lakeFloorM,lakeEvaporationM3,lakeBalanceDiagnostics}=solveRiverLakeRouting({pack,climate,base,repairProjection,warmStart,preparedRouting,water,coupled,receiver,lakeAt,lakes,order,n});
 const basin=new Int32Array(n);for(let k=order.length-1;k>=0;k--){const i=order[k],j=receiver[i];const li=lakeAt[i];basin[i]=li>=0&&lakes[li].root===i&&lakeResults[li].closed?n+li:j<0?i:basin[j];}
 const rivers=base.rivers.map((r,index)=>{const path=riverPaths[index],mouth=path.at(-1),station=path.at(-2)??mouth,discharge=flows.map(q=>q[station]);return {id:r.id,path,streamOrder:Math.max(1,...path.slice(0,-1).map(i=>streamOrder[i])),monthlyDischargeM3s:discharge,seasonalDryMonths:discharge.filter(q=>q<.05).length,flowRegime:discharge.every(q=>q>=.05)?'perennial':discharge.some(q=>q>=.05)?'seasonal':'inactive',catchmentAreaKm2:accumulatedArea[path.at(-2)??mouth],lengthKm:pathLength(r.geometry),basinId:basin[station]>=n?'basin-'+base.lakes[basin[station]-n].id:'basin-ocean-'+pack.gridRefs[basin[station]]};});
 return {version:1,routingReused:reuse,preparedRouting:{pack,climate,water,lakeKey,receiver,lakeAt,lakeResults,storage:storage.slice(),flows,lakeSpinupYears,lakeConverged},preparedWater:{pack,climate,monthly,water,waterTransferDiagnostics},routingBudget,lakeFloorM,lakeEvaporationM3,lakeBalanceDiagnostics,waterTransferDiagnostics,receiver,order,incoming,flows,accumulatedArea,lakeAt,lakeWet,lakes:lakeResults,rivers,water,monthly,basin,...(captureWarmStart?{warmStart:{pack,base,repairProjection,storage:storage.slice()}}:{})};
}
export function generateNaturalGeography(pack,climate,seed,language='zh-TW',options={}){
 const baseDrainage=options.baseDrainage??prepareBaseDrainage(pack);
 if(baseDrainage.pack!==pack)throw Error('Base drainage input mismatch');
 const routing=baseDrainage.routing,lakes=options.lakes?structuredClone(options.lakes).map(l=>({...l,inletIds:[],outletId:null})):discoverLakes(pack,routing,seed).map((l,i)=>({...l,name:language==='zh-TW'?`湖泊 ${i+1}`:`Lake ${i+1}`})),base={version:1,rivers:[],lakes,overlays:[]};
 let h=deriveHydrology(pack,climate,base,{baseDrainage,preparedWater:options.preparedWater??null,soil:options.soil??null,bedrock:options.bedrock??null});
 if(!options.lakes){const dry=new Set(h.lakes.filter(l=>l.converged&&l.dry&&l.closed).map(l=>l.id));if(dry.size){for(let i=lakes.length-1;i>=0;i--)if(dry.has(lakes[i].id))lakes.splice(i,1);h=deriveHydrology(pack,climate,base,{preparedWater:h.preparedWater,baseDrainage,soil:options.soil??null,bedrock:options.bedrock??null});}}
 generateRiverEntities(pack,h,base,lakes,seed,language);
 if(typeof options.onPreparedWater==='function')options.onPreparedWater(h.preparedWater);
 if(typeof options.onPreparedRouting==='function')options.onPreparedRouting(h.preparedRouting);
 return base;
}
