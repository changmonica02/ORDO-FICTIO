import {isOcean,routePack,reconnectDrainage,drainageOrder} from './packDrainage.mjs';
import {lakeFootprint} from './lakeGeometry.mjs';
import {resolveRiverPath} from './riverPath.mjs';
import {prepareLakeStorageCurve} from './lakeStorage.mjs';
import {terrainWaterCapacity} from './terrainWaterCapacity.mjs';
// The physical pack is immutable during a generation; authored channels are not.
export function prepareBaseDrainage(pack){return {pack,routing:routePack(pack)};}
export function prepareHydrologyTopology(pack,base,{repairProjection=false,baseDrainage=null}={}){
 if(baseDrainage&&baseDrainage.pack!==pack)throw Error('Base drainage input mismatch');
 const n=pack.points.length,routing=baseDrainage?.routing??routePack(pack),receiver=routing.receivers.slice(),locked=new Uint8Array(n),lakeAt=new Int32Array(n);lakeAt.fill(-1);
 const byId=new Map(base.rivers.map((r,i)=>[r.id,i])),riverPaths=new Array(base.rivers.length),resolving=new Set();
 const resolve=index=>{
  if(riverPaths[index])return riverPaths[index];if(resolving.has(index))throw Error('River parent routing creates a cycle');resolving.add(index);
  const river=base.rivers[index];let path=resolveRiverPath(pack,river);
  if(river.parentId&&byId.has(river.parentId)){
   const parent=new Set(resolve(byId.get(river.parentId))),junction=path.findIndex(cell=>parent.has(cell));
   // A denser mesh may put a connecting step on the parent before the saved
   // junction. Merge at first contact instead of walking back along the parent.
   if(junction>=0)path=path.slice(0,junction+1);
  }
  resolving.delete(index);return riverPaths[index]=path;
 };
 base.rivers.forEach((_,i)=>resolve(i));
 for(const path of riverPaths)for(let k=0;k<path.length-1;k++){receiver[path[k]]=path[k+1];locked[path[k]]=1;}
 const lakes=base.lakes.map((l,index)=>{
  const f=lakeFootprint(pack,l);for(const i of f.ids){locked[i]=1;if(lakeAt[i]>=0)throw Error('Lake basins overlap');lakeAt[i]=index;}
  // The earliest flood cell has a downstream parent outside the whole lake.
  const root=f.ids.reduce((a,b)=>routing.rank[a]<routing.rank[b]?a:b),outside=routing.receivers[root];
  const queue=[root],seen=new Set([root]);receiver[root]=outside;
  for(let k=0;k<queue.length;k++)for(const j of pack.neighbors[queue[k]])if(f.selected.has(j)&&!seen.has(j)){seen.add(j);queue.push(j);receiver[j]=queue[k];}
  // A saved lake is one reservoir even if the rebuilt mesh samples its
  // narrow neck with disconnected centers. Preserve its authored shoreline.
  for(const j of f.ids)if(!seen.has(j))receiver[j]=root;
  const storageCurve=prepareLakeStorageCurve(l.bed,f.spillM);
  return {...f,root,lake:l,storageCurve,areaKm2:l.bed.filter(b=>b.floorM<l.waterLevelM).reduce((s,b)=>s+b.areaKm2,0),capacityM3:storageCurve.capacityM3,initialStorageM3:l.bed.reduce((s,b)=>s+Math.max(0,l.waterLevelM-b.floorM)*b.areaKm2*1e6,0)};
 });
 reconnectDrainage(pack,receiver,locked,{repairProjection});
 const {order,incoming}=drainageOrder(receiver);
 const accumulatedArea=pack.catchmentAreas.map((a,i)=>!isOcean(pack,i)?a:0);for(const i of order){const j=receiver[i];if(j>=0)accumulatedArea[j]+=accumulatedArea[i];}
 const streamCells=new Uint8Array(n),streamOrder=new Uint8Array(n),maximumOrder=new Uint8Array(n),sameOrder=new Uint8Array(n);
 for(const path of riverPaths)for(const cell of path)if(!isOcean(pack,cell))streamCells[cell]=1;
 for(const cell of order)if(streamCells[cell]){streamOrder[cell]=maximumOrder[cell]?(maximumOrder[cell]+(sameOrder[cell]>1?1:0)):1;const next=receiver[cell];if(next>=0&&streamCells[next]){if(streamOrder[cell]>maximumOrder[next]){maximumOrder[next]=streamOrder[cell];sameOrder[next]=1;}else if(streamOrder[cell]===maximumOrder[next])sameOrder[next]++;}}
 const terrain=pack.points.map((_,i)=>terrainWaterCapacity(pack,i));
 return {pack,base,repairProjection,receiver,lakeAt,riverPaths,lakes,order,incoming,accumulatedArea,streamOrder,terrain};
}
