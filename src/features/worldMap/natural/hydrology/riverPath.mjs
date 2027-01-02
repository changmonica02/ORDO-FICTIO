import {FieldHeap,km} from '../../core/grid/sphericalField.mjs';
import {isOcean} from './packDrainage.mjs';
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
