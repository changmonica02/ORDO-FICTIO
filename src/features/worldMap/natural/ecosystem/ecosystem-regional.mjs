import {km,FieldHeap} from '../../core/grid/sphericalField.mjs';
// Bounded land-only graph distance, independent of number of neighbor rings.
export function regionalNeighborhood(pack,start,radiusKm,allowed){
 const distances=new Map([[start,0]]),heap=new FieldHeap();
 heap.push({cell:start,cost:0});
 while(heap.length){
  const {cell,cost}=heap.pop();
  if(cost>distances.get(cell))continue;
  for(const j of pack.neighbors[cell])if(allowed(j)){
   const d=cost+km(pack.points[cell],pack.points[j]);
   if(d<=radiusKm&&d<(distances.get(j)??Infinity)){distances.set(j,d);heap.push({cell:j,cost:d});}
  }
 }
 return distances;
}
