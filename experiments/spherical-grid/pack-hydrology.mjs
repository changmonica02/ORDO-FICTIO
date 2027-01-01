import {buildDrainageGraph} from '../../src/features/worldMap/core/drainage.mjs';
// Azgaar concepts: depression routing, accumulated precipitation, lake spill,
// major tributary continuation. Entity identity / geometry is independent of Pack.
import {FieldHeap,km,dot,cross} from './geologic-fields.mjs';
import {toLonLat,fromLonLat,pathLength,samplePackClimate} from './spherical-pack.mjs';
import {monthlyWaterBalance,MONTH_DAYS,terrainWaterCapacity,ecologicalWaterIndicators} from './ecosystem-water.mjs';
const isOcean=(pack,i)=>pack.oceanMask?!!pack.oceanMask[i]:pack.heights[i]<0;
export function routePack(pack){return buildDrainageGraph(pack,{ocean:Uint8Array.from(pack.heights,(_,i)=>isOcean(pack,i)?1:0)});}
export function drainageOrder(receivers){
 const incoming=new Uint32Array(receivers.length);for(const j of receivers)if(j>=0)incoming[j]++;
 const degree=incoming.slice(),order=[];for(let i=0;i<degree.length;i++)if(!degree[i])order.push(i);
 for(let k=0;k<order.length;k++){const j=receivers[order[k]];if(j>=0&&!--degree[j])order.push(j);}
 if(order.length!==receivers.length)throw Error('River routing creates a cycle');return {order,incoming};
}
// Reprojected authored channels can point against the new mesh's automatic
// drainage. Redirect only the unresolved surrounding catchment, retaining every
// channel / reservoir edge; an authored cycle remains an error.
export function reconnectDrainage(pack,receiver,locked,{repairProjection=false}={}){
 const n=receiver.length,upstream=Array.from({length:n},()=>[]),solved=new Uint8Array(n),queue=[];
 for(let i=0;i<n;i++){const j=receiver[i];if(j<0){solved[i]=1;queue.push(i);}else upstream[j].push(i);}
 for(let k=0;k<queue.length;k++)for(const i of upstream[queue[k]])if(!solved[i]){solved[i]=1;queue.push(i);}
 if(queue.length===n)return;
 const heap=new FieldHeap(),distance=new Float64Array(n);distance.fill(Infinity);
 for(const cell of queue){distance[cell]=0;heap.push({cell,cost:0});}
 while(heap.length){const {cell,cost}=heap.pop();if(cost>distance[cell])continue;
  for(const j of upstream[cell])if(locked[j]&&!solved[j]){solved[j]=1;distance[j]=cost+km(pack.points[cell],pack.points[j]);heap.push({cell:j,cost:distance[j]});}
  for(const j of pack.neighbors[cell])if(!solved[j]&&!locked[j]){
   const next=cost+km(pack.points[cell],pack.points[j])*(1+Math.max(0,pack.heights[cell]-pack.heights[j])/100);
   if(next<distance[j]){distance[j]=next;receiver[j]=cell;heap.push({cell:j,cost:next});}
  }
  // Finalize a free cell only when its cheapest exit is removed from the heap.
  solved[cell]=1;
 }
 if(solved.some(v=>!v)){
  if(!repairProjection)throw Error('Authored river routing creates a cycle');
  // A changed coastal mesh can map two otherwise valid authored channels to
  // opposing edges. Release the derived edges of each cycle, retaining the
  // authored coordinates and IDs; reroute only those projected exits.
  const visited=new Uint8Array(n);let released=0;
  for(let start=0;start<n;start++)if(!solved[start]&&!visited[start]){
   const path=[],index=new Map();let cell=start;
   while(cell>=0&&!solved[cell]&&!visited[cell]){index.set(cell,path.length);path.push(cell);visited[cell]=1;cell=receiver[cell];if(index.has(cell)){const cycle=path.slice(index.get(cell));for(const c of cycle)locked[c]=0;released++;break;}}
  }
  if(!released)throw Error('Authored river routing creates a cycle');
  // Reconnect to genuine existing outlets; never create an inland sink.
  reconnectDrainage(pack,receiver,locked);
 }
}
export function lakeRimForBed(pack,bed){
 const selected=new Set(bed.map(b=>pack.findCell(b.position))),rim=new Set();
 for(const i of selected)for(const j of pack.neighbors[i])if(!selected.has(j))rim.add(j);
 return [...rim].map(i=>({position:toLonLat(pack.points[i]),heightM:pack.heights[i]}));
}
function lakeFootprint(pack,lake){
 const projected=new Map();
 for(const bed of lake.bed){
  const center=fromLonLat(bed.position),corners=bed.ring.map(fromLonLat),normals=corners.map((p,k)=>{const n=cross(p,corners[(k+1)%corners.length]);return dot(n,center)<0?n.map(v=>-v):n;});
  const first=pack.findCell(bed.position),queue=[first],seen=new Set([first]);
  for(let k=0;k<queue.length;k++){const i=queue[k];if(i!==first&&!normals.every(n=>dot(n,pack.points[i])>=-1e-9))continue;
   if(!projected.has(i)||bed.floorM<projected.get(i).floorM)projected.set(i,bed);
   for(const j of pack.neighbors[i])if(!seen.has(j)){seen.add(j);queue.push(j);}
  }
 }
 const ids=[...projected.keys()],selected=new Set(ids);
 let spill=Infinity,outside=-1,inside=-1;
 for(const i of ids){if(isOcean(pack,i))throw Error('Lake basin overlaps ocean');for(const j of pack.neighbors[i])if(!selected.has(j)&&pack.heights[j]<spill){spill=pack.heights[j];outside=j;inside=i;}}
 if(lake.rim?.length)spill=Math.min(...lake.rim.map(r=>r.heightM));
 if(!Number.isFinite(spill)||outside<0||isOcean(pack,outside))throw Error('Lake basin has no closed terrestrial rim');
 if(!Number.isFinite(lake.waterLevelM)||lake.waterLevelM>spill+.01||lake.waterLevelM<=Math.min(...lake.bed.map(b=>b.floorM)))throw Error('Lake level must lie above its bed and at or below the lowest spill rim');
 return {ids,selected,projected,spillM:spill,outside,inside};
}
export function validateLakeLevel(pack,lake){return lakeFootprint(pack,lake).spillM;}
function discoverLakes(pack,routing,seed){
 const wet=pack.heights.map((h,i)=>!isOcean(pack,i)&&routing.filled[i]-h>5?1:0),seen=new Uint8Array(wet.length),candidates=[];
 for(let i=0;i<wet.length;i++)if(wet[i]&&!seen[i]){
  const q=[i];seen[i]=1;for(let k=0;k<q.length;k++)for(const j of pack.neighbors[q[k]])if(wet[j]&&!seen[j]&&Math.abs(routing.filled[j]-routing.filled[i])<1){seen[j]=1;q.push(j);}
  const area=q.reduce((s,j)=>s+pack.catchmentAreas[j],0);if(area<80)continue;
  const center=q.reduce((a,b)=>pack.heights[a]<pack.heights[b]?a:b),id=`lake-${seed}-${pack.gridRefs[center]}`;
  const bed=q.map(j=>({position:toLonLat(pack.points[j]),floorM:Math.round(pack.heights[j]*100)/100,areaKm2:pack.catchmentAreas[j],ring:pack.rings[j].map(toLonLat)}));
  const lake={id,rim:lakeRimForBed(pack,bed),name:'',notes:'',bed,waterLevelM:Math.round(routing.filled[i]*100)/100,inletIds:[],outletId:null};
  try{lake.waterLevelM=lakeFootprint(pack,{...lake,waterLevelM:Math.min(lake.waterLevelM,routing.filled[i]-.001)}).spillM;candidates.push({lake,area});}catch{/* No artificial basin if the rim is invalid. */}
 }
 const unique=new Set();return candidates.sort((a,b)=>b.area-a.area).filter(x=>{if(unique.has(x.lake.id))return false;unique.add(x.lake.id);return true;}).map((x,i)=>({...x.lake,name:`湖泊 ${i+1}`}));
}
function connect(pack,a,b,blocked=new Set()){
 if(a===b)return [a];if(pack.neighbors[a].includes(b))return [a,b];
 const heap=new FieldHeap(),cost=new Float64Array(pack.points.length),parent=new Int32Array(pack.points.length);cost.fill(Infinity);parent.fill(-1);cost[a]=0;heap.push({cell:a,cost:0});
 while(heap.length){const current=heap.pop(),i=current.cell;if(current.cost>cost[i])continue;if(i===b)break;
  for(const j of pack.neighbors[i]){if((blocked.has(j)&&j!==b)||(isOcean(pack,j)&&j!==b))continue;const d=cost[i]+km(pack.points[i],pack.points[j])+Math.max(0,pack.heights[j]-pack.heights[i])*.1;if(d<cost[j]){cost[j]=d;parent[j]=i;heap.push({cell:j,cost:d});}}
 }
 if(parent[b]<0)throw Error('River geometry has no connected Pack route');
 const out=[b];while(out.at(-1)!==a)out.push(parent[out.at(-1)]);return out.reverse();
}
export function resolveRiverPath(pack,river){
 const anchors=river.geometry.map(p=>pack.findCell(p)).filter((i,k,a)=>!k||i!==a[k-1]);
 if(anchors.length<2||new Set(anchors).size!==anchors.length)throw Error('River geometry loops back on itself');
 const out=[anchors[0]],protectedAnchors=new Set(anchors);
 for(const b of anchors.slice(1)){const a=out.at(-1),blocked=new Set([...protectedAnchors,...out]);blocked.delete(a);blocked.delete(b);out.push(...connect(pack,a,b,blocked).slice(1));}
 if(new Set(out).size!==out.length)throw Error('River geometry loops back on itself');
 return out;
}
// Sorted bed elevations define a piecewise-linear storage curve (m3).
// Preserve the authored bed and exclude cells at or above the spill level.
export function prepareLakeStorageCurve(bed,spillM){
 const sorted=bed.filter(b=>b.floorM<spillM).slice().sort((a,b)=>a.floorM-b.floorM);
 const levels=[],areas=[],volumes=[];
 let area=0,volume=0,previous=sorted[0]?.floorM??spillM;
 for(const b of sorted){
  if(b.floorM!==previous){volume+=(b.floorM-previous)*area*1e6;previous=b.floorM;}
  area+=b.areaKm2;
  if(levels.at(-1)===previous){areas[areas.length-1]=area;}else{levels.push(previous);areas.push(area);volumes.push(volume);}
 }
 return {levels:Float64Array.from(levels),areas:Float64Array.from(areas),volumes:Float64Array.from(volumes),spillM,minimumM:bed.reduce((v,b)=>Math.min(v,b.floorM),Infinity),capacityM3:bed.reduce((s,b)=>s+Math.max(0,spillM-b.floorM)*b.areaKm2*1e6,0)};
}
// Invert storage on the active linear segment; retain dry and spill bounds.
export function lakeLevelForStorage(curve,volume){
 if(volume<=0)return curve.minimumM;
 if(volume>=curve.capacityM3)return curve.spillM;
 const {levels,areas,volumes}=curve;
 let low=0,high=volumes.length;
 while(low+1<high){const mid=Math.floor((low+high)/2);if(volumes[mid]<=volume)low=mid;else high=mid;}
 return Math.min(curve.spillM,Math.max(curve.minimumM,levels[low]+(volume-volumes[low])/(areas[low]*1e6)));
}
// Strict floor < level matches the original wet-bed definition.
export function lakeAreaForLevel(curve,level){
 let low=0,high=curve.levels.length;
 while(low<high){const mid=Math.floor((low+high)/2);if(curve.levels[mid]<level)low=mid+1;else high=mid;}
 return low===0?0:curve.areas[low-1];
}
export function prepareHydrologyTopology(pack,base,{repairProjection=false}={}){
 const n=pack.points.length,routing=routePack(pack),receiver=routing.receivers.slice(),locked=new Uint8Array(n),lakeAt=new Int32Array(n);lakeAt.fill(-1);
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
export function deriveHydrology(pack,climate,base,{repairProjection=false,topology=null,warmStart=null,captureWarmStart=false}={}){
 // A prepared topology is scoped to one immutable generation input.
 if(topology&&(topology.pack!==pack||topology.base!==base||topology.repairProjection!==repairProjection))throw Error('Hydrology topology input mismatch');
 const monthly=samplePackClimate(pack,climate),n=pack.points.length;
 const {receiver,lakeAt,riverPaths,lakes,order,incoming,accumulatedArea,streamOrder,terrain:terrainByCell}=topology??prepareHydrologyTopology(pack,base,{repairProjection});
 const coupled=!!pack.sourceAreas&&climate.months.every(m=>m.landWater),waterKeys=coupled?Object.keys(climate.months[0].landWater).filter(k=>k!=='capacityMm'):[];
 const water=pack.points.map((p,i)=>{
  const t=monthly.map(m=>m.temperature[i]),precip=monthly.map(m=>m.precipitation[i]),terrain=terrainByCell[i];
  if(!coupled||isOcean(pack,i)||pack.sources[i].some(g=>climate.context?.oceanMask?.[g]))return monthlyWaterBalance(t,precip,Math.asin(p[2])*180/Math.PI,{...terrain,relativeHumidity:monthly.map(m=>m.relativeHumidity?.[i]),windMps:monthly.map(m=>m.windMps?.[i])});
  const sample=(field)=>pack.sources[i].reduce((s,g,k)=>s+field[g]*pack.sourceAreas[i][k],0)/pack.catchmentAreas[i];
  const result={...terrain,capacityMm:sample(climate.months[0].landWater.capacityMm)};
  for(const key of waterKeys)result[key]=climate.months.map(m=>sample(m.landWater[key]));
  result.annualDeficit=result.pet.reduce((s,v,m)=>s+Math.max(0,v-result.aet[m]),0);
  result.snowAccumulationMm=result.snowChange.reduce((s,v)=>s+v,0);
  result.waterIndicators=ecologicalWaterIndicators(t,precip,result);
  result.seasonalDiagnostics={source:'coupled-grid',maxBudgetErrorMm:Math.max(...precip.map((v,m)=>Math.abs(v-(result.lakePrecipitation?.[m]??0)-result.aet[m]-result.runoff[m]-result.storageChange[m]-result.snowChange[m]-result.groundwaterChange[m])))};
  return result;
 });
 // Audit the actual routing domain separately from the atmospheric land domain.
 const waterTransferDiagnostics=climate.context?.oceanMask&&pack.sourceAreas&&climate.months.every(m=>m.landWater)?climate.months.map((m,month)=>{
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
 // Each parent grid supplies only its modeled land runoff and direct lake precipitation.
 // Use the same wet child allocation that drove atmospheric partitioning; never
 // substitute total precipitation for runoff after the land budget was closed.
 const routedInputs=climate.months.map((month,m)=>{
  if(!coupled||!month.landWater.lakePrecipitation)return Float64Array.from(pack.catchmentAreas,(a,i)=>isOcean(pack,i)?0:water[i].runoff[m]*a*1000);
  const feedback=climate.lakeFeedback?.[m],wet=feedback?.wetPackCells,frac=feedback?.wetFraction;
  return Float64Array.from(pack.catchmentAreas,(a,i)=>{
   if(isOcean(pack,i))return 0;
   let volume=0;
   for(let k=0;k<pack.sources[i].length;k++){
    const g=pack.sources[i][k],area=pack.sourceAreas[i][k],f=frac?.[g]??0;
    if(climate.context?.oceanMask[g])continue;
    // Full inundation can still discharge existing soil/groundwater storage.
    const runoffShare=f>=1-1e-12?1:wet?.[i]?0:1/(1-f);
    const lakeShare=wet?.[i]&&f>0?1/f:0;
    volume+=area*1000*(month.landWater.runoff[g]*runoffShare+month.landWater.lakePrecipitation[g]*lakeShare);
   }
   return volume;
  });
 });
 if(warmStart&&(warmStart.pack!==pack||warmStart.base!==base||warmStart.repairProjection!==repairProjection||warmStart.storage?.length!==lakes.length||!lakes.every((l,i)=>Number.isFinite(warmStart.storage[i])&&warmStart.storage[i]>=0&&warmStart.storage[i]<=l.capacityM3)))throw Error('Invalid lake warm start');
 const storage=warmStart?Array.from(warmStart.storage):lakes.map(l=>l.initialStorageM3),lakeResults=lakes.map(l=>({id:l.lake.id,spillM:l.spillM,areaKm2:l.areaKm2,months:[]})),flows=[];
 let lakeSpinupYears=0,lakeConverged=false;
 for(let year=0;year<24;year++){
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
  const expectedM3=coupled?pack.sources.reduce((sum,source,i)=>isOcean(pack,i)?sum:sum+source.reduce((v,g,k)=>v+(climate.months[m].landWater.runoff[g]+(climate.months[m].landWater.lakePrecipitation?.[g]??0))*pack.sourceAreas[i][k]*1000,0),0):inputM3;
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
 return {version:1,routingBudget,lakeFloorM,lakeEvaporationM3,lakeBalanceDiagnostics,waterTransferDiagnostics,receiver,order,incoming,flows,accumulatedArea,lakeAt,lakeWet,lakes:lakeResults,rivers,water,monthly,basin,...(captureWarmStart?{warmStart:{pack,base,repairProjection,storage:storage.slice()}}:{})};
}
export function generateNaturalGeography(pack,climate,seed,language='zh-TW',options={}){
 const routing=routePack(pack),lakes=options.lakes?structuredClone(options.lakes).map(l=>({...l,inletIds:[],outletId:null})):discoverLakes(pack,routing,seed).map((l,i)=>({...l,name:language==='zh-TW'?`湖泊 ${i+1}`:`Lake ${i+1}`})),base={version:1,rivers:[],lakes,overlays:[]};
 let h=deriveHydrology(pack,climate,base);
 if(!options.lakes){const dry=new Set(h.lakes.filter(l=>l.converged&&l.dry&&l.closed).map(l=>l.id));if(dry.size){for(let i=lakes.length-1;i>=0;i--)if(dry.has(lakes[i].id))lakes.splice(i,1);h=deriveHydrology(pack,climate,base);}}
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
 for(const l of lakes){l.inletIds=base.rivers.filter(r=>r.mouthLakeId===l.id).map(r=>r.id);l.outletId=base.rivers.find(r=>r.sourceLakeId===l.id)?.id??null;}
 return base;
}

 // Conservative allocation of reservoir evaporation to represented parent areas.
export function buildLakeFeedback(grid,pack,base,hydrology){
 const n=grid.points.length,byId=new Map(hydrology.lakes.map(l=>[l.id,l])),cellsById=new Map();
 if(hydrology.lakeFloorM)for(let i=0;i<hydrology.lakeAt.length;i++){const id=hydrology.lakes[hydrology.lakeAt[i]]?.id;if(id!==undefined){if(!cellsById.has(id))cellsById.set(id,[]);cellsById.get(id).push(i);}}
 return Array.from({length:12},(_,m)=>{
  const evaporationMm=new Float64Array(n),wetFraction=new Float64Array(n),wetPackCells=new Uint8Array(pack.sources.length);
  for(let li=0;li<base.lakes.length;li++){
   const lake=base.lakes[li],result=byId.get(lake.id),month=result?.months[m];if(!month)continue;
   const weights=new Map(),seen=new Set();let total=0;
   const cells=hydrology.lakeFloorM?(cellsById.get(lake.id)??[]).filter(i=>hydrology.lakeFloorM[i]<month.waterLevelM):lake.bed.filter(b=>b.floorM<month.waterLevelM).map(b=>pack.findCell(b.position));
   for(const i of cells){if(hydrology.lakes[hydrology.lakeAt[i]]?.id!==lake.id||seen.has(i))continue;seen.add(i);if(month.storageM3>0)wetPackCells[i]=1;
    for(let k=0;k<pack.sources[i].length;k++){const g=pack.sources[i][k],a=pack.sourceAreas[i][k];weights.set(g,(weights.get(g)??0)+a);total+=a;}
   }
   if(!total&&month.evaporationM3>0){seen.clear();for(const b of lake.bed){const i=pack.findCell(b.position);if(hydrology.lakes[hydrology.lakeAt[i]]?.id!==lake.id||seen.has(i))continue;seen.add(i);for(let k=0;k<pack.sources[i].length;k++){const g=pack.sources[i][k],a=pack.sourceAreas[i][k];weights.set(g,(weights.get(g)??0)+a);total+=a;}}}
   if(!total&&month.evaporationM3>0)throw Error('Lake evaporation has no parent grid allocation: '+lake.id);
   for(const [g,a] of weights){if(!(grid.areas[g]>0))throw Error('Invalid lake feedback area');evaporationMm[g]+=month.evaporationM3*a/total/(grid.areas[g]*1000);}
  }
  for(let i=0;i<wetPackCells.length;i++)if(wetPackCells[i])for(let k=0;k<pack.sources[i].length;k++){const g=pack.sources[i][k];wetFraction[g]+=pack.sourceAreas[i][k]/grid.areas[g];}
  for(let i=0;i<n;i++)wetFraction[i]=Math.min(1,wetFraction[i]);
  return {evaporationMm,wetFraction,wetPackCells};
 });
}
export function lakeFeedbackResidual(a,b){
 let evaporationMm=0,wetFraction=0,changedWetCells=0;
 for(let m=0;m<12;m++)for(let i=0;i<b[m].evaporationMm.length;i++){
  evaporationMm=Math.max(evaporationMm,Math.abs((a?.[m].evaporationMm[i]??0)-b[m].evaporationMm[i]));
  wetFraction=Math.max(wetFraction,Math.abs((a?.[m].wetFraction[i]??0)-b[m].wetFraction[i]));
 }
 for(let m=0;m<12;m++)if(b[m].wetPackCells)for(let i=0;i<b[m].wetPackCells.length;i++)if((a?.[m].wetPackCells?.[i]??0)!==b[m].wetPackCells[i])changedWetCells++;
 return {evaporationMm,wetFraction,changedWetCells,converged:evaporationMm<=.1&&wetFraction<=.001&&changedWetCells===0};
}

// Aitken acceleration of the evaporation fixed point, only on unchanged wet
// footprints and contracting sequences. The extrapolation is a trial input,
// never a convergence claim; the next complete solve checks its true residual.
export const MAX_LAKE_COUPLING_PASSES=8;
export function accelerateLakeFeedback(previous,current,next){
 if(!previous||lakeFeedbackResidual(current,next).changedWetCells||lakeFeedbackResidual(previous,current).changedWetCells)return next;
 return next.map((month,m)=>{
  const evaporationMm=month.evaporationMm.slice();
  for(let i=0;i<evaporationMm.length;i++){
   const a=previous[m].evaporationMm[i],b=current[m].evaporationMm[i],c=month.evaporationMm[i],d=b-a,e=c-b;
   if(Math.abs(d)<1e-9)continue;
   const ratio=e/d,trial=c+e*ratio/(1-ratio);
   if(Math.abs(ratio)<.8&&trial>=0&&Number.isFinite(trial))evaporationMm[i]=trial;
  }
  return {...month,evaporationMm};
 });
}
