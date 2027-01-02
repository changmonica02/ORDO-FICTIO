import {km} from '../../core/grid/sphericalField.mjs';
/** Terrain proxy, not a soil survey. Heights are metres; distances are km. */
export function terrainWaterCapacity(pack,i){
 const h=pack.heights[i],neighbors=pack.neighbors[i].filter(j=>pack.oceanMask?!pack.oceanMask[j]:pack.heights[j]>=0);
 if(!neighbors.length)return {capacityMm:150,slope:0,relativeHeightM:0,elevationM:h};
 const slope=Math.max(...neighbors.map(j=>Math.abs(h-pack.heights[j])/Math.max(1,km(pack.points[i],pack.points[j])*1000)));
 const relativeHeightM=h-neighbors.reduce((s,j)=>s+pack.heights[j],0)/neighbors.length;
 const samples=neighbors.map(j=>({height:pack.heights[j],distance:Math.max(1,km(pack.points[i],pack.points[j])*1000)}));
 const weight=samples.reduce((s,v)=>s+1/v.distance,0);
 const effectiveSlope=Math.sqrt(samples.reduce((s,v)=>s+((h-v.height)/v.distance)**2/v.distance,0)/weight);
 const effectiveRelativeHeight=h-samples.reduce((s,v)=>s+v.height/v.distance,0)/weight;
 const capacityMm=Math.max(60,Math.min(240,180-2200*effectiveSlope-Math.max(0,effectiveRelativeHeight)*.07+Math.min(60,Math.max(0,-effectiveRelativeHeight)*.12)));
 return {capacityMm,slope,relativeHeightM,effectiveSlope,effectiveRelativeHeight,elevationM:h};
}
