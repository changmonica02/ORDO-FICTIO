import {km,FieldHeap} from './geologic-fields.mjs';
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
export function regionalCandidate(pack,i,profiles,allowed){
 const local=profiles[i];
 if(!local||!local.transition)return local?.best??null;
 const totals=new Map(),weights=new Map();
 const e=local.environment;
 for(const [j,d] of regionalNeighborhood(pack,i,150,allowed)){
  if(j===i||!profiles[j])continue;
  const other=profiles[j],v=other.environment;
  if(Math.abs(pack.heights[i]-pack.heights[j])>150||Math.abs(e.mean-v.mean)>2||Math.abs(e.cold-v.cold)>3||Math.abs(e.growingSatisfaction-v.growingSatisfaction)>.12||Math.abs(e.longestDrySeason-v.longestDrySeason)>1||Math.abs((e.aridity??1)-(v.aridity??1))>.15||Math.abs(e.riparian-v.riparian)>.2)continue;
  const w=pack.catchmentAreas[j]*Math.exp(-d/75);
  if(!Number.isFinite(w)||w<=0)continue;
  for(const c of other.candidates){totals.set(c.code,(totals.get(c.code)??0)+w*c.score);weights.set(c.code,(weights.get(c.code)??0)+w);}
 }
 // Only a locally viable, nearly tied candidate can receive a small bonus.
 const eligible=local.candidates.filter(c=>c.score>0&&local.candidates[0].score-c.score<=.12);
 const ranked=eligible.map(c=>({code:c.code,score:c.score+.08*(weights.has(c.code)?totals.get(c.code)/weights.get(c.code):0)})).sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
 return ranked[0]?.code??local.best;
}
