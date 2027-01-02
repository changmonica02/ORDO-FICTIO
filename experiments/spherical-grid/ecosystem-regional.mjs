import {km,FieldHeap} from '../../src/features/worldMap/core/grid/sphericalField.mjs';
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
// Blend continuous suitability evidence, not categorical labels.
export function regionalCandidate(pack,i,profiles,allowed){
 const local=profiles[i];if(!local)return null;
 const e=local.environment,totals=new Map();let weight=0;
 const radius=350;
 for(const [j,d] of regionalNeighborhood(pack,i,radius,allowed)){
  if(j===i||!profiles[j])continue;
  const other=profiles[j],v=other.environment;
  const contrast=((pack.heights[i]-pack.heights[j])/350)**2+((e.mean-v.mean)/4)**2+((e.cold-v.cold)/6)**2+((e.growingSatisfaction-v.growingSatisfaction)/.25)**2+((e.longestDrySeason-v.longestDrySeason)/3)**2+(Math.log1p(e.aridity??1)-Math.log1p(v.aridity??1))**2/.16+((e.riparian-v.riparian)/.3)**2;
  const w=pack.catchmentAreas[j]*Math.exp(-d/175-.5*contrast);
  if(!Number.isFinite(w)||w<=0)continue;
  weight+=w;for(const c of other.candidates)totals.set(c.code,(totals.get(c.code)??0)+w*c.score);
 }
 const influence=.25*weight/(weight+pack.catchmentAreas[i]);
 const ranked=local.candidates.filter(c=>c.score>0&&local.candidates[0].score-c.score<=.12).map(c=>({code:c.code,score:(1-influence)*c.score+influence*(weight?(totals.get(c.code)??0)/weight:c.score)})).sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
 return ranked[0]?.code??local.best;
}
