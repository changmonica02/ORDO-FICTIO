import {buildDrainageGraph} from '../../core/drainage.mjs';
import {FieldHeap,km} from '../../core/grid/sphericalField.mjs';
export const isOcean=(pack,i)=>pack.oceanMask?!!pack.oceanMask[i]:pack.heights[i]<0;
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
