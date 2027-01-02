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
